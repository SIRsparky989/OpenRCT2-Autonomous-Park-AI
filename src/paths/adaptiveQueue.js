/* Adaptive queue demand and guarded access conversion. No alteration of public
 * junctions, occupied tiles, slopes, unknown queue chains or foreign queues. */
function createAdaptiveQueueMotor(engines, registerInitializer){
    "use strict";
    var state, generation=-1, cursor=0, demand={}, last=0;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function reset(){generation=state.generation;cursor=0;demand={};last=0;}
    function initialTarget(kind,guests,design){
        if(!state.queueSizing)return kind.tracked?3:kind.cat==='thrill'?2:1;
        var basic=(kind.tracked?3:kind.cat==='thrill'?2:1)+Math.floor(Math.max(0,guests)/180)+(state.profile===2?1:0);
        if(!state.guestAwareness)return Math.max(2,Math.min(kind.tracked?8:6,basic));
        if(!kind.tracked)return Math.max(2,basic);
        var pieces=design&&Array.isArray(design.steps)?design.steps.filter(function(t){return t.type===1||t.type===2||t.type===3;}).length:0;
        // Station length is a proxy before a train exists. Live trains supersede it.
        return Math.max(basic,Math.ceil(Math.max(12,pieces*6)*(guests>450?1.5:1)/5))+engines.renovationLearning.queueBias(kind.type);
    }
    // Give every construction route the same preference. A one-tile queue is
    // a last-resort candidate, not an automatic reason to refuse a tight ride.
    function placementBias(kind,site,guests){
        if(!state.queueSizing||!kind.flat)return 0;
        var count=(site.paths||[]).filter(function(p){return p.queue;}).length;
        var stations=Math.max(1,(site.portals||[]).length),wanted=initialTarget(kind,guests,site.design),per=count/stations;
        return Math.round(Math.min(wanted,per)*5-Math.max(0,wanted-per)*6-(per<2?45:0));
    }
    function seats(r){
        var heads=r.vehicles||[], sizes=[], seen={};
        if(typeof map.getEntity==='function')heads.forEach(function(id){
            var n=0,cars=0;
            while(id!==null&&id!==undefined&&!seen[id]&&cars++<64){
                var c=map.getEntity(id);if(!c||c.ride!==r.id||!Number.isFinite(c.numSeats))break;
                seen[id]=true;n+=Math.max(0,c.numSeats);id=c.nextCarOnTrain;
            }
            if(n>0)sizes.push(n);
        });
        return {perTrain:sizes.length?Math.max.apply(null,sizes):0,trains:sizes.length,total:sizes.reduce(function(a,b){return a+b;},0)};
    }
    function at(p,z){
        if(!engines.mapSurvey.inside(p.x,p.y))return [];
        return map.getTile(p.x,p.y).elements.filter(function(e){return !e.isGhost&&e.type!=='surface'&&Math.abs(e.baseZ-z)<16;});
    }
    function path(p,z){
        var es=at(p,z),ps=es.filter(function(e){return e.type==='footpath'&&e.baseZ===z;});
        return ps.length===1?ps[0]:null;
    }
    function plain(e){return !!e&&e.slopeDirection==null&&!e.isWide&&e.addition==null&&!e.isBlockedByVehicle;}
    function own(e,r,i){return !!e&&e.isQueue&&e.ride===r.id&&e.station===i;}
    function neighbours(p,z,e){
        var a=[];
        for(var d=0;d<4;d++)if(e.edges&(1<<d)){
            var q=engines.coordinates.add(p,d),n=path(q,z);
            if(n&&(n.edges&(1<<engines.coordinates.rev(d))))a.push({p:q,e:n});
        }
        return a;
    }
    function inspect(r,i){
        var st=(r.stations||[])[i],en=st&&st.entrance;
        if(!st||!en||en.x<0||en.y<0||en.x%32||en.y%32||!Number.isInteger(en.direction)||en.direction<0||en.direction>3)return null;
        var portal={x:en.x/32,y:en.y/32},z=en.z,p=engines.coordinates.add(portal,engines.coordinates.rev(en.direction)),prev=portal,chain=[],seen={};
        while(chain.length<512){
            var e=path(p,z),k=engines.coordinates.key(p);
            if(seen[k]||!own(e,r,i)||!plain(e))return null;
            seen[k]=true;chain.push({p:p,e:e});
            var ns=neighbours(p,z,e).filter(function(n){return !engines.coordinates.same(n.p,prev);});
            if(ns.length!==1)return null;
            if(!(e.edges&(1<<engines.coordinates.direction(p,prev))))return null;
            if(!ns[0].e.isQueue)return {z:z,chain:chain,normal:ns[0],portal:portal};
            prev=p;p=ns[0].p;
        }
        return null;
    }
    function target(r,i,chain){
        var st=r.stations[i],c=seats(r),q=Number(st.queueTime)||0,pop=r.popularity==null?NaN:Number(r.popularity),duration=Number(r.rideTime)||0;
        var pressure=q>=Math.max(3,Math.min(15,Math.ceil(duration/30)))||pop>=65,low=q<=1&&Number.isFinite(pop)&&pop<25;
        if(!c.perTrain)return {tiles:chain.length,capacity:c,wait:q,low:false};
        // About five guests per tile is an estimate, not a native capacity field.
        var dispatch=pressure?Math.max(1.5,Math.min(c.trains+1,1+q*60/Math.max(60,duration))):low ? .6:1;
        return {tiles:Math.max(state.queueSizing?2:1,Math.ceil(c.perTrain*dispatch/5)),capacity:c,wait:q,low:low};
    }
    function material(e){return e.surfaceObject!=null?{object:e.surfaceObject,railings:e.railingsObject,flags:e.isQueue?1:0}:e.object!=null?{object:e.object,railings:0,flags:e.isQueue?3:2}:null;}
    function safeTile(p,z){
        var s=map.getTile(p.x,p.y).elements.filter(function(e){return e.type==='surface';})[0];
        if(!s||!s.hasOwnership)return false;
        // Confirm no guests or staff displaced, including the immediately adjacent tiles.
        if(typeof map.getAllEntities!=='function')return false;
        return !['guest','staff'].some(function(t){return map.getAllEntities(t).some(function(g){return Math.abs(g.x/32-p.x)<2&&Math.abs(g.y/32-p.y)<2&&Math.abs(g.z-z)<24;});});
    }
    function conversion(r,i,chain,t){
        var a=chain.chain, tail=a[a.length-1], n=chain.normal, grow=t.tiles>a.length;
        if(!grow&&a.length<=1)return null;
        var change=grow?n:tail,e=change.e,z=chain.z,ns=neighbours(change.p,z,e);
        if(!plain(e)||ns.length!==2||at(change.p,z).length!==1||!safeTile(change.p,z))return null;
        // The extra normal tile must be a dedicated two-edge spur, never a junction.
        if(grow&&ns.filter(function(v){return !v.e.isQueue;}).length!==1)return null;
        for(var d=0;d<4;d++){
            var p=engines.coordinates.add(change.p,d);
            if(at(p,z).some(function(v){return v.type==='entrance'||v.type==='footpath'&&!ns.some(function(u){return engines.coordinates.same(u.p,p);});}))return null;
        }
        var k=engines.coordinates.key(change.p)+':'+z,owner=state.ownedPaths[k];
        if(owner&&owner.id!==r.id)return null;
        var old=material(e),next=material(grow?tail.e:n.e);
        if(!old||!next)return null;
        return {queueResize:true,id:r.id,index:i,p:change.p,z:z,old:old,next:next,grow:grow,length:a.length,identity:[r.type,r.name,r.object&&r.object.identifier,chain.portal.x,chain.portal.y].join('|'),score:235,label:'Queue '+(grow?'extend ':'shorten ')+r.name,reason:a.length+' → '+t.tiles+' tiles | '+t.capacity.perTrain+' seats/train | '+t.wait+' min'};
    }
    function detour(r,i,ch,t){
        var a=ch.chain;if(a.length<2||t.tiles<=a.length)return null;
        var tail=a[a.length-1],prev=a[a.length-2],normal=ch.normal,z=ch.z;
        var d=engines.coordinates.direction(prev.p,tail.p);
        if(d!==engines.coordinates.direction(tail.p,normal.p)||!plain(tail.e)||!safeTile(tail.p,z)||at(tail.p,z).length!==1)return null;
        var old=material(tail.e),owner=state.ownedPaths[engines.coordinates.key(tail.p)+':'+z];
        if(!old||owner&&owner.id!==r.id)return null;
        // Move only the last queue tile. Build a three-tile U on either side
        // of a straight queue-to-path approach: +2 capacity, no public path edit.
        for(var turn=1;turn<=3;turn+=2){
            var side=(d+turn)%4,tiles=[engines.coordinates.add(prev.p,side),engines.coordinates.add(tail.p,side),engines.coordinates.add(normal.p,side)];
            if(!tiles.every(function(p){return engines.pathGeometry.pathSpace(p,z,true)&&!at(p,z).length&&safeTile(p,z);} ))continue;
            var route=[prev.p].concat(tiles,[normal.p]);
            var ok=tiles.every(function(p,j){
                for(var k=0;k<4;k++){
                    var n=engines.coordinates.add(p,k);
                    if(engines.coordinates.same(n,tail.p)||engines.coordinates.same(n,route[j])||engines.coordinates.same(n,route[j+2]))continue;
                    if(at(n,z).some(function(e){return e.type==='footpath'||e.type==='entrance';}))return false;
                }
                return true;
            });
            if(ok)return {queueResize:true,detour:true,id:r.id,index:i,p:tail.p,z:z,old:old,next:old,tiles:tiles,grow:true,length:a.length,
                identity:[r.type,r.name,r.object&&r.object.identifier,ch.portal.x,ch.portal.y].join('|'),score:235,label:'Queue extend '+r.name+' (detour)',reason:a.length+' → '+t.tiles+' tiles | spare land | '+t.capacity.perTrain+' seats/train | '+t.wait+' min'};
        }
        return null;
    }
    function store(){return context.getParkStorage('Autonomous Park AI');}
    function plan(){
        if(!state.adaptiveQueues||!state.running||state.dry||!state.autonomous||!state.guestAwareness||!engines.moduleSettings.autoBuild())return null;
        if(generation!==state.generation)reset();
        if(date.ticksElapsed-last<256)return null;
        last=date.ticksElapsed;
        var rides=map.rides||[];if(!rides.length)return null;
        try{
            if(store().get('autonomousParkAI.queueEdit.v1'))return null;
            for(var k=0;k<Math.min(4,rides.length);k++){
                var r=rides[(cursor++)%rides.length];
                if(r.status!=='open'||r.classification!=='ride'||engines.incidentRecovery.holds(r.id)||engines.incidentRecovery.broken(r))continue;
                for(var i=0;i<(r.stations||[]).length;i++){
                    var ch=inspect(r,i);if(!ch)continue;
                    var t=target(r,i,ch.chain),id=r.id+':'+i+':'+r.name+':'+ch.portal.x+':'+ch.portal.y;
                    demand[id]=t.low?(demand[id]||0)+1:0;
                    if(t.tiles>ch.chain.length||t.tiles<ch.chain.length&&demand[id]>=4){
                        var c=conversion(r,i,ch,t)||detour(r,i,ch,t);if(c)return c;
                    }
                }
            }
        }catch(e){}
        return null;
    }
    function run(p){
        if(!state.adaptiveQueues)return;
        var ep=state.epoch,gen=state.generation,r=engines.assetOwnership.findRide(p.id),ch=r&&inspect(r,p.index),finished=false;
        if(!ch)return;
        var t={tiles:p.grow?ch.chain.length+1:ch.chain.length-1,capacity:seats(r),wait:r.stations[p.index].queueTime};
        var c=p.detour?detour(r,p.index,ch,t):conversion(r,p.index,ch,t);
        if(!c||c.identity!==p.identity||c.length!==p.length||!engines.coordinates.same(c.p,p.p)||p.detour&&JSON.stringify(c.tiles)!==JSON.stringify(p.tiles))return;
        state.busy=true;
        var key='autonomousParkAI.queueEdit.v1',journal={plan:p,stage:'prepared',completed:[]},ops=[],completed=[];
        function active(){
            var live=engines.assetOwnership.findRide(p.id);
            return state.adaptiveQueues&&state.running&&!state.dry&&!context.paused&&ep===state.epoch&&gen===state.generation&&live&&[live.type,live.name,live.object&&live.object.identifier,ch.portal.x,ch.portal.y].join('|')===p.identity&&
                [p.p].concat(p.tiles||[]).every(function(v){return safeTile(v,p.z);});
        }
        function save(v){try{store().set(key,v);return true;}catch(e){return false;}}
        function finish(ok,msg,clear){
            if(finished)return;finished=true;
            if(gen!==state.generation)return;
            if(clear&&!save(null))msg+='; journal clear failed';
            state.decision=msg;engines.roundMonitor.log(msg);engines.roundMonitor.outcome(engines.roundMonitor.latestRound(),ok?'Completed':'Deferred');engines.lifecycle.finish();
        }
        function native(action,args,cb){
            if(!active())return finish(false,'Queue edit interrupted; journal retained',false);
            context.queryAction(action,args,function(q){
                if(!active())return finish(false,'Queue edit interrupted; journal retained',false);
                if(!engines.actionGateway.validResult(q)||(!park.getFlag('noMoney')&&(!Number.isSafeInteger(q.cost)||park.cash-Math.max(0,q.cost)<engines.reserves.cashReserve())))return cb(false,false);
                context.executeAction(action,args,function(res){engines.mapSurvey.tileCache=null;if(!active())return finish(false,'Queue edit interrupted; journal retained',false);cb(engines.actionGateway.validResult(res),true);});
            });
        }
        function rm(v){return {x:v.x*32,y:v.y*32,z:p.z};}
        function pl(v,m){return engines.pathGeometry.pathArgs(v,p.z,m);}
        function materialMatches(v,m){
            var e=path(v,p.z),actual=material(e||{});
            return !!actual&&actual.object===m.object&&actual.flags===m.flags&&actual.railings===m.railings;
        }
        function matches(len){var live=engines.assetOwnership.findRide(p.id),v=live&&inspect(live,p.index);return !!v&&v.chain.length===len;}
        function add(v,m,remove){
            ops.push({action:remove?'footpathremove':'footpathplace',args:remove?rm(v):pl(v,m),undo:remove?'footpathplace':'footpathremove',undoArgs:remove?pl(v,m):rm(v),
                verify:function(){return remove?!path(v,p.z):materialMatches(v,m);},original:function(){return remove?materialMatches(v,m):!path(v,p.z);}});
        }
        add(p.p,p.old,true);
        (p.detour?p.tiles:[p.p]).forEach(function(v){add(v,p.next,false);});
        journal.operations=ops.map(function(o){return {action:o.action,args:o.args,undo:o.undo,undoArgs:o.undoArgs};});
        function rollback(){
            if(!completed.length)return finish(false,matches(p.length)?'Queue original restored':'Queue rollback unverified; inspect manually',matches(p.length));
            var i=completed[completed.length-1],o=ops[i];
            if(!o.verify())return finish(false,'Queue rollback geometry changed; inspect journal',false);
            native(o.undo,o.undoArgs,function(ok){
                if(!ok||!o.original())return finish(false,'Queue rollback blocked',false);
                completed.pop();journal.completed=completed.slice();if(!save(journal))return finish(false,'Queue rollback journal write failed',false);rollback();
            });
        }
        function step(i){
            if(i===ops.length){
                if(!matches(p.length+(p.detour?2:p.grow?1:-1)))return rollback();
                var k=engines.coordinates.key(p.p)+':'+p.z,owner=state.ownedPaths[k];
                if(owner){
                    delete state.ownedPaths[k];
                    (p.detour?p.tiles:[p.p]).forEach(function(v){engines.assetOwnership.recordPath(v,p.z,p.id,path(v,p.z));});
                    engines.parkStorage.persistPark();
                    if(state.storageError)return finish(false,'Queue verified but ownership storage failed',false);
                }
                state.actions++;return finish(true,p.label+' verified',true);
            }
            var o=ops[i];if(!o.original())return finish(false,'Queue geometry changed; inspect journal',false);
            journal.current=i;if(!save(journal))return finish(false,'Queue journal write failed',false);
            native(o.action,o.args,function(ok,executed){
                if(ok&&o.verify()){completed.push(i);journal.completed=completed.slice();if(!save(journal))return finish(false,'Queue journal write failed',false);step(i+1);}
                else if(!executed||o.original())rollback();else finish(false,'Queue action ambiguous; inspect journal',false);
            });
        }
        try{
            if(!active()||!matches(p.length)||!save(journal))return finish(false,'Queue edit unavailable',false);
            step(0);
        }catch(e){finish(false,'Queue edit error; journal retained',false);}
    }
    function summary(){if(!state.guestAwareness)return '';try{return store().get('autonomousParkAI.queueEdit.v1')?'Queue edit journal retained; inspect last edit before new resizing':'';}catch(e){return '';}}
    return Object.freeze({summary:summary,initialTarget:initialTarget,placementBias:placementBias,seats:seats,inspect:inspect,target:target,plan:plan,run:run,reset:reset,material:material,safeTile:safeTile,path:path});
}
