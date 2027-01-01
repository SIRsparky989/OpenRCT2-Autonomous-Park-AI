/* Bounded rotating local guest/litter heatmap, 8x8 tiles per zone. */
function createParkHeatmapMotor(engines,registerInitializer){
    "use strict";
    var state,cache=null,cursor=0,lc=0,generation=-1;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function reset(){cache=null;cursor=lc=0;generation=state.generation;}
    function survey(){
        if(!state.parkHeatmap||!engines.lifecycle.supported())return null;
        if(generation!==state.generation)reset();
        var now=date.ticksElapsed;if(cache&&now>=cache.tick&&now-cache.tick<128)return cache;
        var r={tick:now,sample:0,litterSample:0,zones:{}};
        function zone(g){
            if(!g||!Number.isFinite(g.x)||!Number.isFinite(g.y)||g.x<0||g.y<0)return null;
            var x=Math.floor(g.x/256),y=Math.floor(g.y/256),key=x+','+y;
            return r.zones[key]||(r.zones[key]={x:x*8+4,y:y*8+4,crowd:0,food:0,drink:0,toilet:0,nausea:0,lost:0,litter:0,queue:0});
        }
        try{
            var guests=map.getAllEntities('guest'),n=Math.min(192,guests.length);
            for(var i=0;i<n;i++){var g=guests[(cursor+i)%guests.length];if(!g||g.isInPark===false)continue;var a=zone(g);if(!a)continue;r.sample++;a.crowd++;
                var fresh={};(g.thoughts||[]).slice(0,5).forEach(function(t){if(t.freshness>0&&t.freshness<=2)fresh[t.type]=true;});
                if(fresh.hungry||Number.isFinite(g.hunger)&&g.hunger<=32)a.food++;
                if(fresh.thirsty||Number.isFinite(g.thirst)&&g.thirst<=32)a.drink++;
                if(fresh.toilet||fresh.need_toilet||Number.isFinite(g.toilet)&&g.toilet>=180)a.toilet++;
                if(Number.isFinite(g.nausea)&&g.nausea>=180)a.nausea++;
                if(fresh.lost)a.lost++;
                if(g.state==='queuing'||g.state==='queueing')a.queue++;
            }cursor=guests.length?(cursor+n)%guests.length:0;
        }catch(e){}
        try{var litter=map.getAllEntities('litter'),m=Math.min(64,litter.length);for(var j=0;j<m;j++){var z=zone(litter[(lc+j)%litter.length]);if(z){z.litter++;r.litterSample++;}}lc=litter.length?(lc+m)%litter.length:0;}catch(e){}
        cache=r;return r;
    }
    function siteBias(r,type,site){
        if(!state.parkHeatmap||!r||!site)return 0;
        var key={28:'food',30:'drink',36:'toilet'}[type];if(!key)return 0;
        var p=site.origin,x=Math.floor(p.x/8),y=Math.floor(p.y/8),sum=0;
        for(var i=-1;i<=1;i++)for(var j=-1;j<=1;j++){var z=r.zones[(x+i)+','+(y+j)];if(z)sum+=z[key]*Math.max(0,1-(Math.abs(p.x-z.x)+Math.abs(p.y-z.y))/24);}
        return Math.min(35,sum*3);
    }
    function report(){if(!state.parkHeatmap)return ['OFF'];var r=survey();if(!r)return ['Unavailable in this park mode'];return ['ON | sampled '+r.sample+' guests / '+r.litterSample+' litter','8x8 tile zones; needs are sampled signals.'].concat(Object.keys(r.zones).map(function(k){return r.zones[k];}).sort(function(a,b){return b.crowd+b.food+b.drink+b.toilet+b.litter+b.lost-a.crowd-a.food-a.drink-a.toilet-a.litter-a.lost;}).slice(0,12).map(function(z){return z.x+','+z.y+' | guests '+z.crowd+' | food '+z.food+' drink '+z.drink+' WC '+z.toilet+' | litter '+z.litter+' nausea '+z.nausea+' lost '+z.lost+' queue '+z.queue;}));}
    return Object.freeze({reset:reset,survey:survey,siteBias:siteBias,report:report});
}
