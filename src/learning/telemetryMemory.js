/* Small optional extension of the existing global learning schema and backups.
 * Deterministic deduplication: one representative run per layout/mode/result.
 * Raw positions, ride IDs, names and unconfirmed failures are never exported. */
function createTelemetryMemoryMotor(engines, registerInitializer){
    "use strict";
    var LIMIT=384;
    function empty(){return {schema:1,records:{}};}
    function dict(x){return !!x&&typeof x==='object'&&!Array.isArray(x);}
    function valid(ok){if(!ok)throw new Error('Invalid live telemetry data');}
    function number(x,min,max){return typeof x==='number'&&isFinite(x)&&x>=min&&x<=max;}
    function count(x,max){return Number.isInteger(x)&&number(x,0,max);}
    function normalizeRecord(r){
        valid(dict(r)&&typeof r.complete==='boolean'&&count(r.ticks,32768)&&r.ticks>=8&&count(r.distinct,1600)&&r.distinct>=2&&count(r.moving,r.ticks)&&r.moving>=4);
        valid(count(r.mode,255)&&['ai','ai-native','player','existing','unclassified'].indexOf(r.source)>=0);
        ['gTicks','reverseTicks','blockTicks','liftTicks'].forEach(function(k){valid(count(r[k],r.ticks));});
        valid(count(r.airTicks,r.gTicks)&&number(r.maxSpeed,0,3000)&&number(r.avgSpeed,0,r.maxSpeed+.01)&&number(r.metres,0,2000000));
        ['positive','negative','lateral'].forEach(function(k){valid(r[k]===null? r.gTicks===0 : r.gTicks>0&&number(r[k],k==='lateral'?0:-30,30));});
        valid(r.complete?Array.isArray(r.ratings)&&r.ratings.length===3&&r.ratings.every(function(v){return number(v,0,32766);}):r.ratings===null);
        valid(Array.isArray(r.sections)&&r.sections.length<=64&&r.sections.every(function(row){return Array.isArray(row)&&row.length===2&&['lift','block','travel'].indexOf(row[0])>=0&&count(row[1],r.ticks);}));
        valid(dict(r.pairs)&&Object.keys(r.pairs).length<=32);
        var pairs={};
        Object.keys(r.pairs).sort().forEach(function(k){
            var p=r.pairs[k];valid(/^\d{1,5},\d{1,5}$/.test(k)&&k.split(',').every(function(t){return Number(t)<=65535;})&&dict(p)&&count(p.n,r.gTicks)&&p.n>=3&&count(p.high,p.n)&&count(p.air,p.n)&&number(p.speed,0,3000));
            pairs[k]={n:p.n,high:p.high,air:p.air,speed:p.speed};
        });
        return {complete:r.complete,ticks:r.ticks,moving:r.moving,maxSpeed:r.maxSpeed,avgSpeed:r.avgSpeed,metres:r.metres,gTicks:r.gTicks,
            positive:r.positive,negative:r.negative,lateral:r.lateral,airTicks:r.airTicks,reverseTicks:r.reverseTicks,blockTicks:r.blockTicks,liftTicks:r.liftTicks,
            sections:r.sections.map(function(s){return s.slice();}),distinct:r.distinct,pairs:pairs,mode:r.mode,source:r.source,ratings:r.ratings===null?null:r.ratings.slice()};
    }
    function normalize(data){
        valid(dict(data)&&data.schema===1&&dict(data.records)&&Object.keys(data.records).length<=LIMIT);
        var out=empty();
        Object.keys(data.records).sort().forEach(function(k){
            valid(/^\d+:\d+:[0-9a-f]{1,8}:[0-9a-f]{1,8}:\d{1,3}:[cf]$/.test(k));
            var r=normalizeRecord(data.records[k]);valid(k.slice(-1)===(r.complete?'c':'f')&&Number(k.split(':')[4])===r.mode);out.records[k]=r;
        });
        return out;
    }
    // More measured track coverage first; tie-break stable, so merging copies never inflates evidence.
    function rank(r){return (r.complete?1000000:0)+r.distinct*100+Math.min(99,r.gTicks/Math.max(1,r.ticks)*99);}
    function better(a,b){
        if(!a)return b;if(!b)return a;
        var x=rank(a),y=rank(b);return x>y?a:y>x?b:JSON.stringify(a)<=JSON.stringify(b)?a:b;
    }
    function trim(data){
        var ks=Object.keys(data.records);
        if(ks.length>LIMIT)ks.sort(function(a,b){return rank(data.records[b])-rank(data.records[a])||(a<b?-1:1);}).slice(LIMIT).forEach(function(k){delete data.records[k];});
    }
    function upsert(data,key,row){
        var clean=normalizeRecord(row);
        valid(/^\d+:\d+:[0-9a-f]{1,8}:[0-9a-f]{1,8}:\d{1,3}:[cf]$/.test(key)&&Number(key.split(':')[4])===clean.mode&&key.slice(-1)===(clean.complete?'c':'f'));
        var prior=data.records[key];var candidate=better(prior,clean);
        if(candidate===prior||prior&&JSON.stringify(candidate)===JSON.stringify(prior))return false;
        data.records[key]=candidate;trim(data);return data.records[key]===candidate;
    }
    function merge(a,b){
        var out=a?normalize(a):empty(), incoming=b?normalize(b):empty();
        Object.keys(incoming.records).forEach(function(k){out.records[k]=better(out.records[k],incoming.records[k]);});trim(out);return normalize(out);
    }
    return Object.freeze({empty:empty,normalize:normalize,upsert:upsert,merge:merge});
}
