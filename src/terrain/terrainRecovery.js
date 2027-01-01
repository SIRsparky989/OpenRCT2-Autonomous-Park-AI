/*
 * Park-local, persistent terrain journal. Only actual, confirmed AI height
 * changes are recorded. Only verified AI demolition releases a project.
 * Restore the original native baseZ/slope, never infer missing terrain.
 */
function createTerrainRecoveryMotor(engines, registerInitializer) {
    "use strict";
    var state, generation=-1, data, loaded=false, dirty=false, locked=false, retry={}, cursor=0, lastPump=-9999, pendingAction=null;
    var KEY='autonomousParkAI.terrainRecovery.v1';
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function reset(){
        generation=state.generation;data={schema:1,next:1,jobs:{}};loaded=false;dirty=false;locked=false;retry={};cursor=0;lastPump=-9999;pendingAction=null;
    }
    function load(){
        if(generation!==state.generation)reset();
        if(loaded)return;
        loaded=true;
        try{
            var saved=context.getParkStorage('Autonomous Park AI').get(KEY);
            if(saved===null||saved===undefined)return;
            if(saved.schema!==1||!Number.isInteger(saved.next)||saved.next<1||!saved.jobs||typeof saved.jobs!=='object'||Array.isArray(saved.jobs))throw Error('Unsupported terrain journal');
            Object.keys(saved.jobs).forEach(function(t){
                var j=saved.jobs[t];
                if(!/^p[1-9]\d*$/.test(t)||Number(t.slice(1))>=saved.next||!j||!Number.isInteger(j.ride)||j.ride<0||
                    ['building','owned','pending'].indexOf(j.status)<0||!j.tiles||typeof j.tiles!=='object'||Array.isArray(j.tiles))throw Error('Invalid terrain project');
                Object.keys(j.tiles).forEach(function(k){
                    var a=j.tiles[k];
                    if(!validTile(a)||key(a.p)!==k||(a.protected!==undefined&&typeof a.protected!=='string'))throw Error('Invalid terrain tile');
                });
            });
            data=JSON.parse(JSON.stringify(saved));
        }catch(e){locked=true;console.log('[Park AI] Terrain recovery protected: '+String(e));}
    }
    function persist(){
        if(!loaded||generation!==state.generation||locked||!dirty||state.dry||!engines.lifecycle.supported())return;
        try{
            context.getParkStorage('Autonomous Park AI').set(KEY,JSON.parse(JSON.stringify(data)));
            dirty=false;
        }catch(e){console.log('[Park AI] Terrain journal write failed: '+String(e));}
    }
    function same(a,b){return !!a&&!!b&&a.z===b.z&&a.slope===b.slope;}
    function validLand(a){return !!a&&Number.isInteger(a.z)&&a.z>=0&&a.z<=2040&&a.z%8===0&&Number.isInteger(a.slope)&&a.slope>=0&&a.slope<=31;}
    function validTile(a){
        return !!a&&a.p&&Number.isInteger(a.p.x)&&Number.isInteger(a.p.y)&&engines.mapSurvey.inside(a.p.x,a.p.y)&&validLand(a.before)&&validLand(a.last);
    }
    function key(p){return p.x+','+p.y;}
    function nativeElements(p){return engines.mapSurvey.inside(p.x,p.y)?map.getTile(p.x,p.y).elements:[];}
    function surface(p){return nativeElements(p).filter(function(e){return e.type==='surface';})[0];}
    function live(p){var g=surface(p);return g?{z:g.baseZ,slope:g.slope}:null;}
    function markProtected(job,k,why){
        var a=job.tiles[k];
        if(a&&!a.protected){a.protected=why;dirty=true;}
    }
    function capture(token,ride,entry,previous){
        if(state.dry||!engines.lifecycle.supported()||!Number.isInteger(ride)||ride<0||!validTile(entry))return token;
        load();if(locked)return token;
        if(!token&&same(entry.before,entry.last))return token;
        var job=token&&data.jobs[token];
        if(!job){
            token='p'+data.next++;job=data.jobs[token]={ride:ride,status:'building',tiles:{}};
        }
        var k=key(entry.p),old=job.tiles[k];
        // Never allow an older project to restore over a newer terrain transaction.
        Object.keys(data.jobs).forEach(function(t){
            if(t!==token&&data.jobs[t].tiles&&data.jobs[t].tiles[k]&&!same(entry.before,entry.last))markProtected(data.jobs[t],k,'later AI terrain edit');
        });
        if(!old)job.tiles[k]={p:{x:entry.p.x,y:entry.p.y},before:{z:entry.before.z,slope:entry.before.slope},last:{z:entry.last.z,slope:entry.last.slope}};
        else {if(previous&&!same(previous,old.last))markProtected(job,k,'terrain changed between AI edits');old.last={z:entry.last.z,slope:entry.last.slope};}
        dirty=true;persist();return token;
    }
    function syncRestored(token,entry){
        if(!token||!entry)return;
        load();var job=data.jobs[token],a=job&&job.tiles[key(entry.p)];
        if(!a||locked)return;
        a.last={z:entry.last.z,slope:entry.last.slope};
        // A step can restore to an intermediate height; retain the first baseline.
        if(same(a.before,a.last)&&!a.protected){delete job.tiles[key(entry.p)];if(job.status==='pending'&&!Object.keys(job.tiles).length)delete data.jobs[token];}
        dirty=true;persist();
    }
    function isProtected(token,p){
        if(!token)return false;load();var j=data.jobs[token],a=j&&j.tiles[key(p)];return locked||!!(a&&a.protected);
    }
    function owned(token,id){
        if(!token)return;
        load();var job=data.jobs[token];
        if(!locked&&job&&job.ride===id){job.status='owned';dirty=true;persist();}
    }
    function release(token,id){
        if(!token)return false;
        load();var job=data.jobs[token];
        if(locked||!job||job.ride!==id||engines.assetOwnership.findRide(id))return false;
        if(Object.keys(job.tiles).length)job.status='pending';else delete data.jobs[token];dirty=true;persist();
        return true;
    }
    function pendingTiles(){
        if(!loaded||locked)return [];
        var out=[];
        Object.keys(data.jobs).forEach(function(t){var j=data.jobs[t];if(!j||j.status!=='pending'||!j.tiles)return;
            Object.keys(j.tiles).forEach(function(k){if(j.tiles[k]&&!j.tiles[k].protected)out.push({token:t,k:k,id:t+':'+k,entry:j.tiles[k]});});
        });
        return out;
    }
    function finishTile(ref){
        var j=data.jobs[ref.token];if(!j)return;
        delete j.tiles[ref.k];delete retry[ref.id];dirty=true;
        if(!Object.keys(j.tiles).length)delete data.jobs[ref.token];
        persist();
    }
    function safe(p){
        if(!state.terrainWork||park.getFlag('forbidLandscapeChanges'))return false;
        var es=nativeElements(p),g=es[0];
        if(es.length!==1||!g||g.type!=='surface'||!g.hasOwnership||g.waterHeight||g.parkFences)return false;
        for(var d=0;d<4;d++){
            var q=engines.coordinates.add(p,d);
            if(nativeElements(q).some(function(e){return e.type!=='surface';}))return false;
        }
        return engines.trackTerrain.terrainSafe(p);
    }
    function active(){
        return state.running&&state.autonomous&&!state.dry&&state.terrainWork&&!context.paused&&engines.lifecycle.supported();
    }
    function pump(){
        if(!active()||state.busy||engines.workScheduler.planningContinuation||engines.workScheduler.buildContinuation)return false;
        load();
        var now=date.ticksElapsed;
        if(locked||now-lastPump<4)return false;
        lastPump=now;
        var all=pendingTiles(),n=all.length;
        if(!n)return false;
        for(var i=0;i<Math.min(n,24);i++){
            var r=all[cursor++%n],a=r.entry,j=data.jobs[r.token];
            if(retry[r.id]>now)continue;
            if(!validTile(a)){markProtected(j,r.k,'invalid saved tile');persist();continue;}
            var current=live(a.p);
            if(same(current,a.before)){finishTile(r);continue;}
            if(!same(current,a.last)){markProtected(j,r.k,'terrain changed externally');persist();continue;}
            if(!safe(a.p)){retry[r.id]=now+96;continue;}
            return restore(r);
        }
        return false;
    }
    function restore(ref){
        var a=ref.entry, epoch=state.epoch, gen=state.generation, args={x:a.p.x*32,y:a.p.y*32,height:a.before.z/8,style:a.before.slope}, round=engines.roundMonitor.latestRound();
        var actionToken={gen:gen};pendingAction=actionToken;state.busy=true;
        function currentJob(){
            return gen===state.generation&&pendingAction===actionToken&&data.jobs[ref.token]&&data.jobs[ref.token].tiles[ref.k]===a;
        }
        function guard(){return currentJob()&&epoch===state.epoch&&active()&&same(live(a.p),a.last)&&safe(a.p);}
        function done(ok,why){
            if(gen!==state.generation||pendingAction!==actionToken)return;
            var valid=currentJob();pendingAction=null;
            if(ok&&valid){finishTile(ref);state.actions++;engines.roundMonitor.event(round,'TERRAIN RESTORED',ref.k+' | Z '+a.before.z+' slope '+a.before.slope);}
            else {
                if(valid&&!same(live(a.p),a.last)&&!same(live(a.p),a.before))markProtected(data.jobs[ref.token],ref.k,'terrain changed during repair');
                retry[ref.id]=date.ticksElapsed+128;
                engines.roundMonitor.event(round,'TERRAIN DEFERRED',ref.k+' | '+why);
            }
            persist();state.busy=false;
        }
        try{
            context.queryAction('landsetheight',args,function(q){
                try{
                    var budget=park.getFlag('noMoney')||(q&&typeof q.cost==='number'&&isFinite(q.cost)&&park.cash-Math.max(0,q.cost)>=engines.reserves.cashReserve());
                    if(!guard()||!engines.actionGateway.validResult(q)||!budget){done(false,'unsafe, unavailable or reserve');return;}
                    context.executeAction('landsetheight',args,function(result){
                        if(gen!==state.generation||pendingAction!==actionToken)return;
                        var ok=engines.actionGateway.validResult(result)&&same(live(a.p),a.before);
                        done(ok,ok?'':'native result not verified');
                    });
                }catch(e){done(false,String(e));}
            });
        }catch(e){done(false,String(e));}
        return true;
    }
    // A successful explicit single-tile edit while automation is idle protects
    // this tile even if the player subsequently returns it to its AI height.
    // Other terrain operations are protected by live height/slope comparison.
    function observe(e){
        if(state.dry||state.busy||!engines.lifecycle.supported()||!e||e.action!=='landsetheight'||!engines.actionGateway.validResult(e.result))return;
        var args=e.args||{};
        if(!Number.isFinite(args.x)||!Number.isFinite(args.y))return;
        load();if(locked)return;
        var k=key({x:Math.floor(args.x/32),y:Math.floor(args.y/32)});
        Object.keys(data.jobs).forEach(function(t){var j=data.jobs[t];if(j&&j.tiles&&j.tiles[k])markProtected(j,k,'player terrain edit');});
        persist();
    }
    function summary(){
        load();
        if(locked)return 'Terrain recovery: protected storage';
        var n=pendingTiles().length, protectedCount=0,retained=0;
        Object.keys(data.jobs).forEach(function(t){var j=data.jobs[t];if(!j||!j.tiles)return;Object.keys(j.tiles).forEach(function(k){
            if(j.tiles[k].protected)protectedCount++;else if(j.status!=='pending')retained++;
        });});
        return n||protectedCount||retained?'Terrain recovery: '+n+' pending | '+retained+' tracked | '+protectedCount+' protected':'';
    }
    return Object.freeze({capture:capture,syncRestored:syncRestored,owned:owned,release:release,pump:pump,persist:persist,observe:observe,summary:summary,isProtected:isProtected});
}
