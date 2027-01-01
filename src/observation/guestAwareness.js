/* Geographic service needs: actual fresh guest thoughts, capacity and coverage.
 * This module only recommends. The construction motor still validates site and budget.
 */
function createGuestAwarenessMotor(engines, registerInitializer) {
    "use strict";
    var state, cached = null, cursor = 0, generation = -1;
    registerInitializer(7.5, function(){state=engines.parkState.state;});
    var TYPES = [30,28,36];
    var names = {30:'Drinks',28:'Food',36:'Toilets'};

    function needType(thought) {
        if (!thought || thought.freshness === 0 || thought.freshness > 2) return 0;
        var t = String(thought.type || '').toLowerCase();
        if (t === 'thirsty') return 30;
        if (t === 'hungry') return 28;
        if (t === 'toilet' || t === 'need_toilet') return 36;
        return 0;
    }

    function survey(s) {
        var result = {tick:date.ticksElapsed, sample:0, services:{}};
        if (!state.guestAwareness || !s || !s.open || s.guests <= 0) return result;
        if (generation !== state.generation) { generation=state.generation; cached=null; cursor=0; }
        if (cached && date.ticksElapsed >= cached.tick && date.ticksElapsed-cached.tick < 96) return cached;
        TYPES.forEach(function(type){
            var rides=map.rides.filter(function(r){return r.type===type;}),
                open=rides.filter(function(r){return r.status==='open';});
            result.services[type]={type:type,total:rides.length,open:open.length,positions:open.map(engines.guestDemand.rideLocation).filter(Boolean),
                spots:[],unserved:[],count:0,target:Math.max(1,Math.ceil(s.guests/(type===30?Math.max(100,250-Math.max(0,(typeof climate!=='undefined'&&climate.current&&climate.current.temperature||16)-20)*8):250))),urgent:false,ratio:0};
        });
        try {
            var guests=map.getAllEntities('guest'), n=Math.min(256,Math.max(48,Math.ceil(Math.sqrt(guests.length)*8)),guests.length);
            for (var i=0;i<n;i++) {
                var g=guests[(cursor+i)%guests.length]; if(!g||g.isInPark===false)continue;
                result.sample++;
                var seen={}, thoughts=g.thoughts||[];
                for(var j=0;j<Math.min(5,thoughts.length);j++){
                    var t=needType(thoughts[j]); if(t)seen[t]=true;
                }
                TYPES.forEach(function(t){
                    if(!seen[t]) return;
                    var item=result.services[t]; item.count++;
                    if(Number.isFinite(g.x)&&Number.isFinite(g.y)&&g.x>=0&&g.y>=0){
                        var p={x:g.x/32,y:g.y/32};item.spots.push(p);
                        // Unknown stall coordinates aren't evidence of poor geographic coverage.
                        if(!item.open || item.positions.length===item.open && !item.positions.some(function(q){
                            return Math.abs(p.x-q.x)+Math.abs(p.y-q.y)<=15;
                        }))item.unserved.push(p);
                    }
                });
            }
            cursor=guests.length?(cursor+n)%guests.length:0;
        }catch(e){ /* Missing guest API: retain ordinary capacity policy. */ }
        TYPES.forEach(function(t){
            var v=result.services[t];v.ratio=result.sample?v.count/result.sample:0;
            var evidence=v.count>=Math.min(3,Math.max(1,Math.ceil(result.sample*.035))) && v.ratio>=.045, strong=v.ratio>=.10;
            // Do not add a stall forever just because one guest is hungry.
            // Strong sampled need permits an extra service above nominal capacity.
            var ceiling=v.total+Math.max(1,Math.ceil(v.ratio*s.guests/Math.max(50,200-v.ratio*300)));
            if(evidence && (!v.open || v.unserved.length>=Math.max(1,Math.ceil(result.sample*.025)) || strong)){
                v.target=Math.max(v.target,Math.min(ceiling,v.total+1));
                v.urgent=v.total<v.target;
            }else if(v.open && v.unserved.length>=Math.max(1,Math.ceil(result.sample*.015))){
                v.target=Math.max(v.target,Math.min(ceiling,v.total+1));
            }
            // A correctly placed but not-yet-open service is pending capacity.
            // Avoid an unlimited cascade of new stalls while awaiting native opening.
            if(v.total>v.open){v.target=Math.min(v.target,v.total);v.urgent=false;}
            v.reason=names[t]+': '+v.open+'/'+v.total+' open/total; '+v.count+'/'+result.sample+' need; '+v.unserved.length+' distant; target '+v.target+(v.urgent?' URGENT':'');
        });
        cached=result;return result;
    }

    function urgentTypes(report) {
        return Object.keys(report.services).map(Number).filter(function(t){return report.services[t].urgent;});
    }

    function siteBias(report,type,site) {
        var v=report.services[type];
        if(!v || !v.spots.length) return 0;
        var points=v.unserved.length?v.unserved:v.spots, origin=site.origin;
        var proximity=points.reduce(function(n,p){return n+Math.max(0,20-Math.abs(p.x-origin.x)-Math.abs(p.y-origin.y));},0);
        var separation=v.positions.length?Math.min.apply(null,v.positions.map(function(p){return Math.abs(p.x-origin.x)+Math.abs(p.y-origin.y);})):20;
        // Prefer need hotspots rather than another stall beside the existing one.
        return Math.min(150,proximity*1.5)+Math.min(18,separation)*3-(separation<5&&v.positions.length?65:0);
    }
    function summary(report){
        return TYPES.filter(function(t){return report.services[t];}).map(function(t){return report.services[t].reason;}).join(' | ');
    }
    return Object.freeze({survey:survey,urgentTypes:urgentTypes,siteBias:siteBias,summary:summary});
}
