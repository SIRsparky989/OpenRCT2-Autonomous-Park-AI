/* Bounded independent distribution sampling; missing API fields remain unknown. */
function createGuestStatisticsMotor(engines,registerInitializer){
    "use strict";
    var state,cache=null,cursor=0,generation=-1;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function reset(){cache=null;cursor=0;generation=state.generation;}
    function survey(){
        if(!state.guestStatistics||!engines.lifecycle.supported())return null;if(generation!==state.generation)reset();
        var now=date.ticksElapsed;if(cache&&now>=cache.tick&&now-cache.tick<128)return cache;
        var r={tick:now,sample:0,fields:{},preferences:[]},names=['happiness','energy','hunger','thirst','nausea','toilet','cash','minIntensity','maxIntensity'];
        names.forEach(function(k){r.fields[k]={n:0,sum:0,bins:[0,0,0,0]};});
        try{var guests=map.getAllEntities('guest'),n=Math.min(192,guests.length);for(var i=0;i<n;i++){
            var g=guests[(cursor+i)%guests.length];if(!g||g.isInPark===false)continue;r.sample++;
            if(Number.isFinite(g.minIntensity)&&g.minIntensity>=0&&g.minIntensity<=15&&Number.isFinite(g.maxIntensity)&&g.maxIntensity>=g.minIntensity&&g.maxIntensity<=15&&Number.isFinite(g.happiness)&&g.happiness>=0&&g.happiness<=255)r.preferences.push({min:g.minIntensity,max:g.maxIntensity,happy:g.happiness});
            names.forEach(function(k){var v=g[k];if(!Number.isFinite(v)||v<0)return;
                var intensity=k==='maxIntensity'||k==='minIntensity',step=intensity?4:k==='cash'?250:64;if(intensity&&v>15||k!=='cash'&&!intensity&&v>255)return;
                var f=r.fields[k];f.n++;f.sum+=v;f.bins[Math.min(3,Math.floor(v/step))]++;
            });
        }cursor=guests.length?(cursor+n)%guests.length:0;}catch(e){}
        cache=r;return r;
    }
    function demandBias(kind,r){
        if(!state.guestStatistics||!r||!kind)return 0;
        var f=r.fields.maxIntensity,key={28:'hunger',30:'thirst',36:'toilet'}[kind.type];
        if(key){f=r.fields[key];return f.n>=12?Math.min(12,Math.round(30*f.bins[key==='toilet'?3:0]/f.n)):0;}
        if(f.n<12)return 0;var low=f.bins[0]/f.n;
        var min=r.fields.minIntensity,high=min.n>=12?(min.bins[2]+min.bins[3])/min.n:0;
        return kind.cat==='gentle'?Math.round(10*low-8*high):kind.cat==='rollercoaster'?Math.round(10*high-7*low):kind.cat==='thrill'?Math.round(7*high):0;
    }
    function report(){if(!state.guestStatistics)return ['OFF'];var r=survey();if(!r)return ['Unavailable in this park mode'];return ['ON | '+r.sample+' sampled guests','Raw native scale: needs 0-255; preferred intensity 0-15; cash in money units.','Bins from low to high; missing fields are unknown.'].concat(Object.keys(r.fields).map(function(k){var f=r.fields[k];return k+': '+(f.n?'mean '+(f.sum/f.n).toFixed(1)+' | bins '+f.bins.join('/')+' | n='+f.n:'unknown');}));}
    return Object.freeze({reset:reset,survey:survey,demandBias:demandBias,report:report});
}
