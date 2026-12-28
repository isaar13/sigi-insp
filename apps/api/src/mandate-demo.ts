export function mandateDemoEnabled(env:NodeJS.ProcessEnv=process.env){
 if(env.INSP_MANDATE_DEMO!=='1'||env.NODE_ENV==='production'||!env.DATABASE_URL)return false;
 try{
  const url=new URL(env.DATABASE_URL);
  const database=decodeURIComponent(url.pathname.slice(1));
  return ['postgres:','postgresql:'].includes(url.protocol)&&database.endsWith('_test');
 }catch{
  return false;
 }
}
