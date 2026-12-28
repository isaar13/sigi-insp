import {test,expect} from './fixtures';
for(const marker of ['primeiro','segundo'])test(`cenário ${marker} começa com conta e catálogos independentes`,async({request})=>{
 const pre=await(await request.get('/api/state')).json();
 expect((await request.post('/api/auth/login',{headers:{'x-csrf-token':pre.csrf},data:{email:'admin@insp.test',password:'INSP-Teste-2026!'}})).ok()).toBe(true);
 let state=await(await request.get('/api/state')).json();const user=state.user;
 expect(user.name).toBe('Administrador INSP');expect(user.modules).toEqual(['transport','tasks']);
 const headers={'x-csrf-token':state.csrf};
 expect((await request.patch(`/api/users/${user.id}`,{headers,data:{name:`Alterado no cenário ${marker}`,email:user.email,department_id:user.department_id,roles:user.roles,active:true,modules:[...user.modules,'processes']}})).ok()).toBe(true);
 const login=await(await request.get('/api/state')).json();expect((await request.post('/api/auth/login',{headers:{'x-csrf-token':login.csrf},data:{email:user.email,password:'INSP-Teste-2026!'}})).ok()).toBe(true);
 state=await(await request.get('/api/state')).json();
 const workspace=await(await request.get('/api/processes/workspace')).json(),type=workspace.types.find((t:any)=>t.key==='general');
 expect(type.validation_reference).toBe('');
 expect((await request.put(`/api/processes/types/${type.id}`,{headers:{'x-csrf-token':state.csrf},data:{name:type.name,group:type.group,confidentiality:type.confidentiality,workflow:[{label:'Etapa alterada no cenário',role:'hr',department_id:null}],validation_reference:`Referência alterada no cenário ${marker}`,active:true,retention_days:null}})).ok()).toBe(true);
});
