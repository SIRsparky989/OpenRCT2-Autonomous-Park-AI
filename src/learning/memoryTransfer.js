/*
 * Validate and merge schema-1 global knowledge only. Exact result tuples are
 * deduplicated and re-scored; never import ownership or other park state.
 * Unknown schemas are rejected, not silently replaced.
 */
function createMemoryTransferMotor(engines, registerInitializer) {
    "use strict";
    function own(o,k){return Object.prototype.hasOwnProperty.call(o,k);}
    function dict(o){return !!o&&typeof o==='object'&&!Array.isArray(o);}
    function count(n){return Number.isSafeInteger?Number.isSafeInteger(n)&&n>=0:Number.isInteger(n)&&n>=0&&n<=9007199254740991;}
    function requireValid(ok,msg){if(!ok)throw new Error('Invalid learning data: '+msg);}
    function clone(o){return JSON.parse(JSON.stringify(o));}
    function parseEvidence(k){
        if(k==='physics')return {rv:null,physics:true};
        var a=k.split(':').map(Number);
        requireValid(a.length===3&&a.join(':')===k&&a.every(function(x){return Number.isFinite(x)&&x>=0&&x<32767;}),'rating tuple');
        return {rv:a,physics:false};
    }
    function resultRecord(fingerprints,source,legacy,type){
        var a={n:0,sum:0,bad:0,hard:0,good:0,physics:0,fingerprints:{},source:{}};
        Object.keys(fingerprints).sort().forEach(function(k){
            requireValid(fingerprints[k]===true,'result flag');
            if(k.indexOf('terrain:')===0){
                var underlying=k.slice(8);
                requireValid(underlying!=='physics'&&own(fingerprints,underlying),'terrain evidence');
                parseEvidence(underlying);a.fingerprints[k]=true;return;
            }
            var e=parseEvidence(k), r=engines.globalMemory.ratingEvidence(e.rv,e.physics,legacy,type);
            a.fingerprints[k]=true;a.n++;a.sum+=r.score;
            if(r.bad)a.bad++;else a.good++;
            if(r.hard)a.hard++;if(e.physics)a.physics++;
        });
        requireValid(a.n>0,'empty layout');
        requireValid(dict(source),'source map');
        Object.keys(source).sort().forEach(function(k){
            requireValid(['ai','ai-native','player','existing','unclassified'].indexOf(k)>=0&&count(source[k])&&source[k]<=a.n,'source count');
            if(source[k])a.source[k]=source[k];
        });
        return a;
    }
    function normalize(data){
        requireValid(dict(data)&&data.schema===1&&dict(data.layouts)&&dict(data.motifs),'unsupported schema');
        var clean={schema:1,layouts:{},motifs:{},observations:0};
        Object.keys(data.layouts).sort().forEach(function(k){
            requireValid(/^\d+:\d+:[0-9a-f]{1,8}:[0-9a-f]{1,8}$/.test(k),'layout key');
            var a=data.layouts[k];
            requireValid(dict(a)&&dict(a.fingerprints),'layout record');
            var type=Number(k.split(':')[0]),r=resultRecord(a.fingerprints,a.source,false,type);
            function totals(v){return a.n===v.n&&a.bad===v.bad&&a.hard===v.hard&&a.good===v.good&&a.physics===v.physics&&
                Number.isFinite(a.sum)&&Math.abs(a.sum-v.sum)<=1e-6*Math.max(1,v.n);}
            // Accept the previous hard-excitement rule only for valid legacy
            // totals. Preserve all exact raw evidence and recompute scores.
            requireValid(totals(r)||totals(resultRecord(a.fingerprints,a.source,true,type)),'layout evidence totals');
            if(a.geometry!==undefined){
                requireValid(Array.isArray(a.geometry)&&a.geometry.length===7&&a.geometry.every(function(x,i){return count(x)&&x<=(i===4?1000:i===5?4096:65535);})&&a.geometry[1]<=a.geometry[0]&&a.geometry[5]>0,'engineering geometry');
                r.geometry=a.geometry.slice();
            }
            clean.layouts[k]=r;clean.observations+=r.n;
        });
        requireValid(data.observations===clean.observations,'observation total');
        Object.keys(data.motifs).sort().forEach(function(type){
            var table=data.motifs[type];
            requireValid(/^\d+$/.test(type)&&dict(table)&&Object.keys(table).length<=180,'motif table');
            var dst={};
            Object.keys(table).sort().forEach(function(k){
                var t=table[k];
                requireValid(dict(t)&&Array.isArray(t.seq)&&t.seq.length>=3&&t.seq.length<=8&&
                    t.seq.every(function(x){return Number.isInteger(x)&&x>=0&&x<=65535;})&&t.seq.join(',')===k&&
                    count(t.n)&&t.n>0&&Number.isFinite(t.sum)&&t.sum>=0&&t.sum<=t.n*100+0.001&&
                    count(t.bad)&&t.bad<=t.n&&count(t.underground),'motif record');
                dst[k]={seq:t.seq.slice(),n:t.n,sum:t.sum,bad:t.bad,underground:t.underground};
            });
            clean.motifs[type]=dst;
        });
        if(data.teachings!==undefined){
            requireValid(Array.isArray(data.teachings)&&data.teachings.length<=4096,'teacher lessons');
            clean.teachings=data.teachings.map(function(v){
                requireValid(dict(v)&&count(v.type)&&typeof v.layout==='string'&&/^\d+:\d+:[0-9a-f]{1,8}:[0-9a-f]{1,8}$/.test(v.layout)&&
                    Number(v.layout.split(':')[0])===v.type&&typeof v.family==='string'&&v.family.length<=16000&&/^[a-z0-9|:,]+$/.test(v.family)&&
                    ['standard','gentle','restricted'].indexOf(v.context)>=0&&['learn','reject'].indexOf(v.label)>=0&&
                    Array.isArray(v.ratings)&&v.ratings.length===3&&v.ratings.every(function(x){return Number.isFinite(x)&&x>=0&&x<32767;}),'teacher lesson');
                if(v.from!==undefined)requireValid(typeof v.from==='string'&&/^\d+:\d+:[0-9a-f]{1,8}:[0-9a-f]{1,8}$/.test(v.from),'teacher comparison');
                var row={type:v.type,layout:v.layout,family:v.family,context:v.context,label:v.label,ratings:v.ratings.slice()};
                if(v.from!==undefined)row.from=v.from;return row;
            });
        }
        if(data.telemetry!==undefined)clean.telemetry=engines.telemetryMemory.normalize(data.telemetry);
        return clean;
    }
    function merge(current,incoming){
        var a=normalize(current),b=normalize(incoming);
        Object.keys(b.layouts).forEach(function(k){
            var n=b.layouts[k],p=a.layouts[k];
            if(!p){a.layouts[k]=n;return;}
            var overlap=Object.keys(n.fingerprints).some(function(s){return s.indexOf('terrain:')!==0&&own(p.fingerprints,s);});
            Object.keys(n.fingerprints).forEach(function(s){p.fingerprints[s]=true;});
            Object.keys(n.source).forEach(function(s){p.source[s]=overlap?Math.max(p.source[s]||0,n.source[s]):(p.source[s]||0)+n.source[s];});
            var result=resultRecord(p.fingerprints,p.source,false,Number(k.split(':')[0]));
            if(p.geometry||n.geometry)result.geometry=(p.geometry||n.geometry).slice();
            a.layouts[k]=result;
        });
        a.observations=Object.keys(a.layouts).reduce(function(n,k){return n+a.layouts[k].n;},0);
        Object.keys(b.motifs).forEach(function(type){
            var t=a.motifs[type]||(a.motifs[type]={});
            Object.keys(b.motifs[type]).forEach(function(k){
                var v=b.motifs[type][k],old=t[k];
                // Aggregates have no per-layout IDs in schema 1: adding overlapping
                // counts would inflate evidence. Keep the more sampled aggregate.
                if(!old)t[k]=v;
                else {
                    var most=v.n>old.n?v:old;
                    t[k]={seq:most.seq.slice(),n:most.n,sum:most.sum,bad:most.bad,underground:Math.max(old.underground,v.underground)};
                }
            });
            var keys=Object.keys(t);
            if(keys.length>180){
                keys.sort(function(x,y){return engines.globalMemory.motifRank(t[y])-engines.globalMemory.motifRank(t[x])||(x<y?-1:x>y?1:0);});
                keys.slice(180).forEach(function(k){delete t[k];});
            }
        });
        if(a.teachings||b.teachings){
            var t={};(b.teachings||[]).concat(a.teachings||[]).forEach(function(v){t[v.layout+'|'+v.context]=v;});
            a.teachings=Object.keys(t).map(function(k){return t[k];});
        }
        if(a.telemetry||b.telemetry)a.telemetry=engines.telemetryMemory.merge(a.telemetry,b.telemetry);
        return a;
    }
    return Object.freeze({normalize:normalize,merge:merge,clone:clone});
}
