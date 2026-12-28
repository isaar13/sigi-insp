import 'dotenv/config';
import pg from 'pg';
import {performance} from 'node:perf_hooks';

const testUrl=process.env.TEST_DATABASE_URL;
if(!testUrl)throw new Error('Defina TEST_DATABASE_URL para uma base separada terminada em _test.');
let testName;
try{
 const url=new URL(testUrl);
 testName=decodeURIComponent(url.pathname.slice(1));
 if(!['postgres:','postgresql:'].includes(url.protocol)||!testName.endsWith('_test'))throw new Error();
}catch{
 throw new Error('Base de carga inválida; nenhum dado foi alterado.');
}

process.env.DATABASE_URL=testUrl;
process.env.SEED_PASSWORD='INSP-Teste-2026!';
process.env.UPLOAD_DIR='instance/test-uploads/carga';
process.env.INSP_INTEGRATIONS_ENABLED='0';

const {buildApp}=await import('../apps/api/src/server.js');
const {migrate,seed}=await import('../packages/database/cli.js');

const testPool=new pg.Pool({connectionString:testUrl,options:'-c timezone=Atlantic/Cape_Verde'});
const actual=(await testPool.query('SELECT current_database() name')).rows[0].name;
if(actual!==testName)throw new Error('A ligação não corresponde à base de carga configurada.');

await migrate();
await testPool.query('TRUNCATE stock_items,stock_categories,stock_locations,departments,users,vehicles,drivers,settings,files,login_attempts,sessions,scheduled_events,email_outbox RESTART IDENTITY CASCADE');
await testPool.query('INSERT INTO settings(id) VALUES(true)');
await seed();

const app=await buildApp();

const unauthenticated=await app.inject({method:'GET',url:'/api/state'});
if(unauthenticated.statusCode!==200)throw new Error(`Falha ao preparar estado público: ${unauthenticated.statusCode}`);

const loginState=await app.inject({method:'GET',url:'/api/state'});
const csrf=loginState.json().csrf;
const csrfCookie=loginState.cookies.find(item=>item.name==='insp_csrf')?.value;
if(!csrfCookie)throw new Error('O estado inicial não devolveu o cookie CSRF esperado.');
const login=await app.inject({
 method:'POST',
 url:'/api/auth/login',
 headers:{'x-csrf-token':csrf,cookie:`insp_csrf=${csrfCookie}`},
 payload:{email:'admin@insp.test',password:'INSP-Teste-2026!'},
});
if(login.statusCode!==200)throw new Error(`Falha ao preparar sessão de carga: ${login.statusCode}`);
const cookie=login.cookies.find(item=>item.name==='insp_session')?.value;
if(!cookie)throw new Error('A sessão de carga não devolveu o cookie esperado.');
const authenticatedState=await app.inject({method:'GET',url:'/api/state',headers:{cookie:`insp_session=${cookie}`}});

async function request(headers={}) {
 return app.inject({method:'GET',url:'/api/state',headers});
}

function percentile(values,number){
 if(!values.length)return 0;
 const ordered=[...values].sort((left,right)=>left-right);
 const index=Math.ceil(number/100*ordered.length)-1;
 return ordered[Math.max(0,index)];
}

async function measure(name,operation,{iterations=200,concurrency=5}={}){
 const durations=[];
 let failures=0;
 let cursor=0;
 async function worker(){
  while(cursor<iterations){
   const index=cursor++;
   const started=performance.now();
   try{
    const response=await operation(index);
    if(response.statusCode>=400)failures++;
   }catch{
    failures++;
   }finally{
    durations.push(performance.now()-started);
   }
  }
 }
 await Promise.all(Array.from({length:concurrency},worker));
 return {
  name,
  iterations,
  concurrency,
  p50_ms:Number(percentile(durations,50).toFixed(2)),
  p95_ms:Number(percentile(durations,95).toFixed(2)),
  p99_ms:Number(percentile(durations,99).toFixed(2)),
  failures,
 };
}

const authenticatedHeaders={cookie:`insp_session=${cookie}`,'x-csrf-token':authenticatedState.json().csrf};
const scenarios=[
 await measure('health',async()=>app.inject({method:'GET',url:'/health'})),
 await measure('estado-nao-autenticado',()=>request()),
 await measure('estado-autenticado',()=>request(authenticatedHeaders)),
];

for(const concurrency of [1,5,10]){
 const name=`estado-autenticado-c${concurrency}`;
 scenarios.push(await measure(name,()=>request(authenticatedHeaders),{iterations:300,concurrency}));
}

const p95Max=Math.max(...scenarios.map(scenario=>scenario.p95_ms));
const failures=scenarios.reduce((total,scenario)=>total+scenario.failures,0);
const report={
 generated_at:new Date().toISOString(),
 database:testName,
 target_p95_ms:3000,
 p95_max_ms:p95Max,
 target_met:p95Max<=3000&&failures===0,
 scenarios,
};

console.log(JSON.stringify(report,null,2));
await app.close();
await testPool.end();
