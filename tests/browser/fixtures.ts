import {test as base} from '@playwright/test';
import {resetBrowserDatabase} from './database';
export * from '@playwright/test';
export const test=base.extend<{isolatedDatabase:void}>({
 isolatedDatabase:[async({},use,testInfo)=>{
  if(testInfo.config.workers!==1)throw Error('Esta suíte partilha uma base de testes; execute com um único worker.');
  await resetBrowserDatabase();await use();
 },{auto:true}]
});
