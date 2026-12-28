import {browserDatabaseUrl,browserDatabase,captureBrowserCatalogs,resetBrowserDatabase} from './database';
export default async function setup(){
 process.env.DATABASE_URL=browserDatabaseUrl();
 const pool=await browserDatabase();
 try{
  const {migrate}=await import('../../packages/database/cli.js');await migrate();
  process.env.INSP_BROWSER_CATALOGS=await captureBrowserCatalogs();
  await resetBrowserDatabase();
 }finally{await pool.end();}
}
