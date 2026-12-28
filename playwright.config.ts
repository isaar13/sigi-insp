import 'dotenv/config';
import {defineConfig} from '@playwright/test';
import {browserDatabaseUrl} from './tests/browser/database';
process.env.DATABASE_URL=browserDatabaseUrl();
export default defineConfig({testDir:'./tests/browser',workers:1,fullyParallel:false,timeout:45000,globalSetup:'./tests/browser/setup.ts',use:{baseURL:'http://127.0.0.1:8002',headless:true,trace:'retain-on-failure',screenshot:'only-on-failure'},webServer:{command:'node build/apps/api/src/server.js',url:'http://127.0.0.1:8002/health',reuseExistingServer:false,env:{DATABASE_URL:process.env.TEST_DATABASE_URL,APP_URL:'http://127.0.0.1:8002',PORT:'8002',HOST:'127.0.0.1',COOKIE_SECURE:'0',UPLOAD_DIR:'instance/test-uploads/browser',INSP_INTEGRATIONS_ENABLED:'1',SNIPEIT_READ_TOKEN:'',OSTICKET_API_KEY:''}}});
