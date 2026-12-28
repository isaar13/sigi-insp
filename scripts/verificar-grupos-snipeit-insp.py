"""Render native list/API responses in memory; never create HTTP sessions or records."""
import base64,json,subprocess
from pathlib import Path

php=r'''<?php
chdir('/var/www/html');require 'vendor/autoload.php';$app=require 'bootstrap/app.php';$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(function($e){fwrite(STDERR,get_class($e).': '.$e->getMessage().PHP_EOL);exit(1);});
$app->setLocale('pt-PT');$app['view']->share('debug_in_production',false);$user=App\Models\User::findOrFail(1);Illuminate\Support\Facades\Auth::setUser($user);
$app['view']->share('errors',new Illuminate\Support\ViewErrorBag());
$groups=['all'=>null,'tablets'=>[3],'computers'=>[2,8],'laptops'=>[5],'desktops'=>[2],'undeployable'=>null];$results=[];
foreach($groups as $group=>$ids){
 $request=Illuminate\Http\Request::create('http://10.72.48.223:8000/hardware?'.($group==='undeployable'?'status_type=Undeployable':'insp_group='.$group),'GET');
 $request->setUserResolver(fn()=>$user);$app->instance('request',$request);$app['url']->setRequest($request);
 $route=$app['router']->getRoutes()->match($request);$route->setContainer($app);$request->setRouteResolver(fn()=>$route);
 $view=$app->call([$route->getController(),$route->getActionMethod()],['request'=>$request]);
 $html=$view instanceof Illuminate\Contracts\View\View?$view->render():$view->getContent();
 if(strpos($html,'insp-asset-groups')===false)throw new RuntimeException('Missing group controls');
 $query=['limit'=>100,'offset'=>0];if($ids!==null)$query['category_id']=$ids;
 if($group==='undeployable')$query['status_type']='Undeployable';
 $api=Illuminate\Http\Request::create('http://10.72.48.223:8000/api/v1/hardware?'.http_build_query($query),'GET');
 $api=App\Http\Requests\FilterRequest::createFrom($api);$api->setContainer($app);$api->setRedirector($app['redirect']);
 $api->setUserResolver(fn()=>$user);$app->instance('request',$api);$app['url']->setRequest($api);
 $apiRoute=$app['router']->getRoutes()->match($api);$apiRoute->setContainer($app);$api->setRouteResolver(fn()=>$apiRoute);
 $api->validateResolved();
 $response=(new App\Http\Middleware\SetPaginationDefaults())->handle($api,fn($request)=>$app->call([$apiRoute->getController(),$apiRoute->getActionMethod()],['request'=>$request]));
 $json=is_array($response)?json_encode($response,JSON_THROW_ON_ERROR):$response->getContent();$data=json_decode($json,true,512,JSON_THROW_ON_ERROR);
 if(!isset($data['total'],$data['rows']))throw new RuntimeException('Unexpected native table response');
 foreach($data['rows'] as $row){if($ids!==null&&!in_array((int)$row['category']['id'],$ids,true))throw new RuntimeException('Mixed category in filtered list');}
 $results[$group]=['html'=>base64_encode($html),'json'=>base64_encode($json),'count'=>$data['total']];
}
$categories=App\Models\Category::where('category_type','asset')->whereNull('deleted_at')->orderBy('name')->get(['id','name']);
$categoryResults=[];$renderedHtml=null;$categoryCountTotal=0;
foreach($categories as $category){
 $request=Illuminate\Http\Request::create('http://10.72.48.223:8000/hardware?insp_category='.(int)$category->id,'GET');
 $request->setUserResolver(fn()=>$user);$app->instance('request',$request);$app['url']->setRequest($request);
 $route=$app['router']->getRoutes()->match($request);$route->setContainer($app);$request->setRouteResolver(fn()=>$route);
 $view=$app->call([$route->getController(),$route->getActionMethod()],['request'=>$request]);
 $html=$view instanceof Illuminate\Contracts\View\View?$view->render():$view->getContent();
 if(strpos($html,'insp_category='.(int)$category->id)===false)throw new RuntimeException('Missing category tab '.$category->name);
 foreach($categories as $listed)if(strpos($html,'insp_category='.(int)$listed->id)===false)throw new RuntimeException('Incomplete category list: '.$listed->name);
 $query=['limit'=>100,'offset'=>0,'category_id'=>[(int)$category->id]];
 $api=Illuminate\Http\Request::create('http://10.72.48.223:8000/api/v1/hardware?'.http_build_query($query),'GET');
 $api=App\Http\Requests\FilterRequest::createFrom($api);$api->setContainer($app);$api->setRedirector($app['redirect']);
 $api->setUserResolver(fn()=>$user);$app->instance('request',$api);$app['url']->setRequest($api);
 $apiRoute=$app['router']->getRoutes()->match($api);$apiRoute->setContainer($app);$api->setRouteResolver(fn()=>$apiRoute);
 $api->validateResolved();
 $response=(new App\Http\Middleware\SetPaginationDefaults())->handle($api,fn($request)=>$app->call([$apiRoute->getController(),$apiRoute->getActionMethod()],['request'=>$request]));
 $json=is_array($response)?json_encode($response,JSON_THROW_ON_ERROR):$response->getContent();$data=json_decode($json,true,512,JSON_THROW_ON_ERROR);
 if(!isset($data['total'],$data['rows']))throw new RuntimeException('Unexpected category table response');
 foreach($data['rows'] as $row)if((int)$row['category']['id']!==(int)$category->id)throw new RuntimeException('Mixed category in filtered list '.$category->name);
 $categoryCountTotal+=$data['total'];$renderedHtml=base64_encode($html);
 $categoryResults[]=['id'=>(int)$category->id,'name'=>$category->name,'count'=>$data['total']];
}
if($categoryCountTotal!==App\Models\Asset::whereNull('deleted_at')->count())throw new RuntimeException('Category counts do not cover the active inventory');
echo json_encode(['groups'=>$results,'categories'=>$categoryResults,'category_tabs_html'=>$renderedHtml]);
'''
result=subprocess.run(['ssh','-o','BatchMode=yes','-o','ConnectTimeout=5','-o','StrictHostKeyChecking=yes','-o','HostKeyAlias=10.72.48.198','inspadmin@10.72.48.223','docker exec -i snipeit-app-1 php'],input=php,text=True,capture_output=True)
if result.returncode:
    print(result.stdout[:1500]);print(result.stderr);raise SystemExit(result.returncode)
data=json.loads(result.stdout);dest=Path('/tmp/insp-asset-group-review');dest.mkdir(mode=0o700,exist_ok=True)
for group,value in data['groups'].items():
    for extension in ['html','json']:
        p=dest/(group+'.'+extension);p.write_bytes(base64.b64decode(value[extension]));p.chmod(0o600)
(dest/'categories.html').write_bytes(base64.b64decode(data['category_tabs_html']));(dest/'categories.html').chmod(0o600)
print(json.dumps({'groups':{group:value['count'] for group,value in data['groups'].items()},'categories':data['categories']},ensure_ascii=False))
