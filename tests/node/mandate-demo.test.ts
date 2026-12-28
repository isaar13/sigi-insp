import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mandateDemoEnabled} from '../../apps/api/src/mandate-demo.js';

const testEnv={INSP_MANDATE_DEMO:'1',NODE_ENV:'development',DATABASE_URL:'postgresql://demo:secret@localhost/insp_demo_test'};

test('demonstração exige ativação explícita e base PostgreSQL terminada em _test',()=>{
 assert.equal(mandateDemoEnabled(testEnv),true);
 assert.equal(mandateDemoEnabled({...testEnv,INSP_MANDATE_DEMO:'0'}),false);
 assert.equal(mandateDemoEnabled({...testEnv,DATABASE_URL:'postgresql://demo:secret@localhost/insp_demo'}),false);
 assert.equal(mandateDemoEnabled({...testEnv,NODE_ENV:'production'}),false);
 assert.equal(mandateDemoEnabled({...testEnv,DATABASE_URL:'not-a-url'}),false);
});
