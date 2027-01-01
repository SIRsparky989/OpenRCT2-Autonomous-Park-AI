/* Translate live measurements into conservative candidate ranking.
 * Two distinct measured layouts are required for generalized track-pair advice.
 * Native physics, legal geometry, scenario constraints and E/I/N remain authoritative. */
function createTelemetryBiasMotor(engines, registerInitializer){
    "use strict";
    var dataset=null, index={};
    function rebuild(data){
        dataset=data;index={};
        if(!data)return;
        // Count distinct layouts per type / directed pair. Ignore partial failures,
        // reverse pairs, poor coverage and single-tick transient peaks.
        Object.keys(data.records).forEach(function(k){
            var row=data.records[k],type=k.split(':')[0],layout=k.split(':').slice(0,4).join(':');
            if(!row.complete||row.gTicks<row.ticks*.75||!row.ratings)return;
            var table=index[type]||(index[type]={});
            Object.keys(row.pairs).forEach(function(p){
                var rec=row.pairs[p], entry=table[p]||(table[p]={layouts:{},n:0,high:0,good:0,air:0});
                if(entry.layouts[layout])return;entry.layouts[layout]=true;
                entry.n++;entry.high+=rec.high/rec.n;
                if(row.ratings[0]>=500&&row.ratings[1]<=1000&&row.ratings[2]<=750){entry.good++;entry.air+=rec.air/rec.n;}
            });
        });
    }
    function score(data,type,d,key,revision){
        if(!data||!d||!d.steps||d.steps.length<2)return 0;
        if(dataset!==data||lastRevision!==revision){rebuild(data);lastRevision=revision;}
        var mode=Number.isInteger(d.operatingMode)?d.operatingMode:1,v=0;
        var exact=data.records[key+':'+mode+':c'];
        if(exact&&exact.gTicks>=exact.ticks*.75){
            if(exact.lateral>1.8)v-=Math.min(12,(exact.lateral-1.8)*6);
            if(exact.positive>4.5)v-=Math.min(12,(exact.positive-4.5)*5);
            if(exact.negative< -2)v-=Math.min(8,(-2-exact.negative)*4);
            // Airtime reward only on measured, well-rated airtime-oriented types.
            if([52,68,91,92].indexOf(type)>=0&&exact.ratings[0]>=550&&exact.ratings[1]<=950&&exact.ratings[2]<=700)
                v+=Math.min(5,exact.airTicks/Math.max(1,exact.moving)*20);

        }
        var table=index[type],seen={};
        if(table)for(var i=1;i<d.steps.length;i++){
            var pair=d.steps[i-1].type+','+d.steps[i].type,r=table[pair];
            if(seen[pair]||!r||r.n<2||d.steps[i].lift||d.steps[i-1].lift)continue;
            seen[pair]=true;
            var harsh=r.high/r.n;
            v-=Math.min(7,harsh*15);
            if(r.good>=2&&harsh<.07)v+=Math.min(3,1+r.air/r.good*4);
        }
        return Math.max(-35,Math.min(15,v));
    }
    var lastRevision=-1;
    return Object.freeze({score:score});
}
