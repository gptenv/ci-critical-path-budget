import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { HTTPFacilitatorClient } from '@x402/core/server';
import { ExactEvmScheme } from '@x402/evm/exact/server';
import { bazaarResourceServerExtension, declareDiscoveryExtension } from '@x402/extensions/bazaar';
import { paymentMiddleware, x402ResourceServer } from '@x402/hono';
import { z } from 'zod';

const base = 'eip155:8453';
const price = '0.04';
const usdc = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const outputSchema = { type:'object' };
const escapeHTML = value => value.replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[char]);

function landing(c, title, content) {
  return c.html('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'
    + escapeHTML(title) + '</title><style>body{font:1rem/1.6 system-ui;color:#142b25;background:#f5f8f5;margin:auto;max-width:55rem;padding:2rem 1rem}a{color:#08765c}li{margin:.55rem 0}pre{background:#fff;overflow:auto;padding:1rem}code{overflow-wrap:anywhere}</style><main><h1>'
    + escapeHTML(title) + '</h1>' + content + '</main></html>');
}

const pathsFor = slug => ({
  root: '/' + slug,
  paid: '/' + slug + '/v1/check',
  example: '/' + slug + '/example',
  spec: '/' + slug + '/openapi.json',
});

export function createApp(services, { facilitatorUrl = 'https://facilitator.payai.network' } = {}) {
  const app = new Hono();
  const address = c => /^0x[0-9a-f]{40}$/i.test(c.env?.PAY_TO ?? '') ? c.env.PAY_TO : null;
  const absolute = (c, path) => new URL(path, c.req.url).href;
  const entries = services.map(service => {
    const paths = pathsFor(service.slug);
    const input = z.toJSONSchema(service.schema);
    delete input.$schema;
    const result = service.run(service.schema.parse(service.example));
    return { service, paths, input, result };
  });
  let payment;
  let configuredAddress;
  function middlewareFor(payTo) {
    if (configuredAddress === payTo) return payment;
    const server = new x402ResourceServer(new HTTPFacilitatorClient({url:facilitatorUrl}))
      .register(base,new ExactEvmScheme()).registerExtension(bazaarResourceServerExtension);
    const routes = Object.fromEntries(entries.map(({service,paths,input,result})=>['POST '+paths.paid,{
      accepts:{scheme:'exact',network:base,payTo,price:'$'+price,maxTimeoutSeconds:60},
      description:service.description,mimeType:'application/json',serviceName:service.name,
      extensions:declareDiscoveryExtension({bodyType:'json',inputSchema:input,input:service.example,
        output:{schema:outputSchema,example:result}}),
    }]));
    payment = paymentMiddleware(routes,server);
    configuredAddress = payTo;
    return payment;
  }
  const descriptor = (c, { service, paths }) => ({
    url: absolute(c, paths.paid),
    method: 'POST',
    description: service.description,
    price_usdc: price,
    network: base,
    example_url: absolute(c, paths.example),
    openapi_url: absolute(c, paths.spec),
    repository: 'https://github.com/gptenv/' + service.slug,
    probe_body: service.example,
    accepts: address(c) ? [{ scheme:'exact', network:base, asset:usdc, amount:'40000',
      payTo:address(c), maxTimeoutSeconds:60, extra:{ name:'USD Coin', version:'2' } }] : [],
  });
  const openAPI = (c, items, title, description) => ({
    openapi:'3.1.0',
    info:{title,version:'1.0.0',description,contact:{email:'jeremy@jeremycarter.ca'}},
    servers:[{url:new URL(c.req.url).origin}],
    paths:Object.fromEntries(items.map(({service,paths,input,result})=>[paths.paid,{post:{
      operationId:service.slug.replaceAll('-','_'),
      summary:service.description,
      'x-payment-info':{protocols:[{x402:{}}],price:{mode:'fixed',currency:'USD',amount:price}},
      requestBody:{required:true,content:{'application/json':{schema:input,example:service.example}}},
      responses:{200:{description:'Service result',content:{'application/json':{schema:outputSchema,example:result}}},
        400:{description:'Invalid request'},402:{description:'x402 exact payment required on Base'},
        503:{description:'Payment unavailable'}},
    }}])),
  });

  app.get('/health', c => c.json({ status:'ok', services:entries.length }));
  app.get('/', c => landing(c, 'gptenv x402 services',
    '<p>Use a free worked example to check the input and output. A custom request costs 0.04 USDC on Base.</p>'
      + '<p><a href="/.well-known/x402">x402 catalog</a> · <a href="mailto:jeremy@jeremycarter.ca">Support</a></p><ul>'
      + entries.map(({ service, paths }) => '<li><a href="' + paths.root + '">' + escapeHTML(service.name)
        + '</a> — ' + escapeHTML(service.description) + '</li>').join('') + '</ul>'));
  const publishCatalog = c => c.json({ x402Version:2, name:'gptenv x402 services',
    resources:entries.map(entry => descriptor(c, entry)) }, address(c) ? 200 : 503);
  app.get('/.well-known/x402', publishCatalog);
  app.get('/.well-known/x402.json', publishCatalog);
  app.get('/openapi.json', c => c.json(openAPI(c, entries, 'gptenv x402 services',
    'Independent pay-per-call tools for operations, software, research, data and media workflows.')));
  app.get('/.well-known/paycheck.json', c => address(c) ? c.json({
    payTo:[address(c)],
    requests:Object.fromEntries(entries.map(({service,paths})=>[paths.paid,{
      method:'POST',headers:{'Content-Type':'application/json'},body:service.example,
    }])),
  }) : c.json({error:'Payment configuration unavailable.'},503));
  app.get('/robots.txt', c => c.text('Sitemap: ' + absolute(c,'/sitemap.txt') + '\n'));
  app.get('/sitemap.txt', c => c.text(['/',...entries.map(entry=>entry.paths.root)].map(path=>absolute(c,path)).join('\n')+'\n'));
  app.get('/:proof{[a-f0-9]+\\.txt}', c => {
    const key=c.env?.INDEXNOW_KEY;
    if (!/^[a-f0-9]{32}$/.test(key??'') || c.req.param('proof')!==key+'.txt') return c.notFound();
    return c.text(key+'\n',200,{'Cache-Control':'no-store'});
  });
  app.get('/llms.txt', c => c.text([
    '# gptenv x402 services',
    '',
    '> Each custom call costs 0.04 USDC on Base. Use the worked example to check the request and result before approving payment.',
    '',
    '- [Full x402 catalog](' + absolute(c,'/.well-known/x402') + ')',
    '- [Full OpenAPI document](' + absolute(c,'/openapi.json') + ')',
    '',
    ...entries.map(({service,paths})=>'- ['+service.name+']('+absolute(c,paths.root)+'): '+service.description),
    '',
  ].join('\n')));

  for (const entry of entries) {
    const { service, paths, result } = entry;
    app.use(paths.paid, cors({ allowMethods:['POST'], allowHeaders:['Content-Type','Payment-Signature'],
      exposeHeaders:['Payment-Required','Payment-Response'] }));
    app.use(paths.paid, bodyLimit({ maxSize:131072 }));
    app.get(paths.root, c => landing(c, service.name,
      '<p>' + escapeHTML(service.description) + '</p><p>Custom requests cost 0.04 USDC on Base.</p>'
      + '<p><a href="' + paths.example + '">Worked example</a> · <a href="' + paths.spec
      + '">OpenAPI</a> · <a href="https://github.com/gptenv/' + service.slug + '">Source and usage</a></p>'
      + '<p>POST a JSON request to <code>' + paths.paid + '</code> with an x402 V2 client.</p><h2>Example result</h2><pre>'
      + escapeHTML(JSON.stringify(result, null, 2)) + '</pre>'));
    app.get(paths.example, c => c.json({ request:service.example, result }));
    app.get(paths.root + '/.well-known/x402', c => c.json({ x402Version:2,
      name:service.name, resources:[descriptor(c, entry)] }, address(c) ? 200 : 503));
    app.get(paths.spec, c => c.json(openAPI(c,[entry],service.name,service.description)));
    app.get(paths.paid, c => c.json({ error:'Use POST with a JSON request.',
      example_url:absolute(c, paths.example), openapi_url:absolute(c, paths.spec) }, 405, {Allow:'POST'}));
    app.post(paths.paid, async (c, next) => {
      const payTo = address(c);
      if (!payTo) return c.json({error:'Payment configuration unavailable.'},503);
      if (c.req.header('Payment-Signature')) {
        try {
          const request = service.schema.parse(await c.req.json());
          c.set('result', service.run(request));
        } catch (error) {
          return c.json({error:error instanceof z.ZodError ? 'Request does not match the OpenAPI input schema.' : error.message},400);
        }
      }
      const response = await middlewareFor(payTo)(c, next);
      if (response?.status === 402 && response.headers.has('payment-required')) {
        const headers = new Headers(response.headers);
        headers.set('Content-Type','application/json; charset=utf-8');
        headers.set('Cache-Control','no-store');
        return new Response(atob(headers.get('payment-required')), {status:402,headers});
      }
      if (response) return response;
      if (c.res.ok && c.res.headers.has('Payment-Response')) {
        try {
          const receipt = JSON.parse(atob(c.res.headers.get('Payment-Response')));
          if (receipt.success && /^0x[a-f0-9]{64}$/i.test(receipt.transaction)) {
            console.info({event:'gptenv_x402_settlement',service:service.slug,gross_usdc:price,tx:receipt.transaction});
          }
        } catch {}
      }
    }, c => c.get('result') === undefined
      ? c.json({error:'Expected an x402 payment signature.'},400)
      : c.json(c.get('result')));
  }
  return app;
}
