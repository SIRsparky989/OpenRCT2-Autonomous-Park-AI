/* Local bounded connectivity survey. No movement or native guest routing changes. */
function createPathNetworkAnalysisMotor(engines,registerInitializer){
    "use strict";
    var state,cache={},generation=-1,epoch=-1,last=null,cacheCount=0;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function reset(){cache={};cacheCount=0;last=null;generation=state.generation;epoch=Math.floor(date.ticksElapsed/128);}
    function inspect(p,z){
        if(!state.pathNetworkAnalysis||!p)return null;
        if(generation!==state.generation||epoch!==Math.floor(date.ticksElapsed/128)||cacheCount>=128)reset();
        var key=p.x+','+p.y+','+z;if(Object.prototype.hasOwnProperty.call(cache,key))return cache[key];
        function paths(q){return engines.mapSurvey.elements(q.x,q.y).filter(function(e){return e.type==='footpath'&&!e.isGhost&&!e.isQueue&&Number.isInteger(e.edges);});}
        var result=null;
        try{
            var root=paths(p).filter(function(e){return e.baseZ===z;})[0];
            if(root){var todo=[{p:p,e:root}],seen={},nodes=0,branches=0,ends=0,edgeCount=0;
                for(var i=0;i<todo.length&&nodes<24;i++){
                    var t=todo[i],id=t.p.x+','+t.p.y+','+t.e.baseZ;if(seen[id])continue;seen[id]=true;nodes++;var degree=0;
                    for(var dir=0;dir<4;dir++){
                        if(!(t.e.edges&(1<<dir)))continue;var h=engines.entranceSeed.edgeHeight(t.e,dir);if(h===null)continue;
                        var q=engines.coordinates.add(t.p,dir),rev=engines.coordinates.rev(dir);
                        var e=paths(q).filter(function(a){return (a.edges&(1<<rev))&&engines.entranceSeed.edgeHeight(a,rev)===h;})[0];
                        if(e){degree++;todo.push({p:q,e:e});}
                    }
                    edgeCount+=degree;if(degree>=3)branches++;if(degree<=1)ends++;
                }
                result={nodes:nodes,branches:branches,ends:ends,edges:edgeCount,limited:nodes>=24};last=result;
            }
        }catch(e){}
        cacheCount++;cache[key]=result;return result;
    }
    function siteBias(site,z){if(!state.pathNetworkAnalysis||!site)return 0;var m=inspect(site.anchor,z);return m?Math.max(-8,Math.min(18,m.nodes*.35+m.branches*1.5-(m.nodes<3?8:0))):0;}
    function report(){if(generation!==state.generation)reset();return !state.pathNetworkAnalysis?['OFF']:['ON | reciprocal normal path edges, height-compatible, no queue links','Local score only; native guest pathfinding stays unchanged.',last?'Last anchor: '+last.nodes+' reachable tiles'+(last.limited?' (sample cap)':'')+' | branches '+last.branches+' | dead ends '+last.ends:'No candidate anchor sampled yet.'];}
    return Object.freeze({reset:reset,inspect:inspect,siteBias:siteBias,report:report});
}
