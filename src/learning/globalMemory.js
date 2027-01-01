/*
 * Global, installation-local track learning. No park IDs, ownership, cash,
 * terrain placement failures, prices, temporary cooldowns or visitor economics
 * are copied across parks. Only measured design evidence is shared.
 */
function createGlobalMemoryMotor(engines, registerInitializer) {
    "use strict";
    var state, memory, dirty = false, loaded = false, error = '', revision = 0, locked = false;
    var KEY = 'autonomousParkAI.globalLearning.v1';
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function empty() { return {schema:1, layouts:{}, motifs:{}, observations:0}; }
    function load() {
        if (loaded) return;
        memory = empty(); loaded = true;
        try {
            var data = context.sharedStorage && context.sharedStorage.get(KEY);
            if(data!==undefined&&data!==null)memory=engines.memoryTransfer.normalize(data);
        } catch(e){locked=true;error=String(e);console.log('[Park AI] Global memory protected: '+error);}
    }

    // Only the owner of the memory commits a validated snapshot.
    function snapshot(){
        load();
        if(locked)throw new Error('Global memory is protected: '+error);
        return engines.memoryTransfer.clone(memory);
    }
    function commitSnapshot(data){
        load();
        if(locked)throw new Error('Global memory is protected: '+error);
        var next=engines.memoryTransfer.normalize(data);
        if(!context.sharedStorage||typeof context.sharedStorage.set!=='function')throw new Error('Shared storage unavailable');
        // Commit first, then replace live state. Never write an unsupported schema.
        context.sharedStorage.set(KEY,engines.memoryTransfer.clone(next));
        memory=next;dirty=false;error='';revision++;
    }

    function flush() {
        if (!loaded || !dirty || locked) return;
        try {
            if (!context.sharedStorage || typeof context.sharedStorage.set !== 'function') {
                error = 'shared storage unavailable'; return;
            }
            context.sharedStorage.set(KEY, engines.memoryTransfer.clone(memory));
            dirty = false; error = '';
        } catch (e) {
            if (error !== String(e)) console.log('[Park AI] Global memory write failed: ' + e);
            error = String(e);
        }
    }

    // Two independent 32-bit hashes + length avoid storing enormous layout
    // strings. Track identity retains native ride type and canonical geometry.
    function digest(s) {
        var a = 2166136261, b = 5381;
        for (var i = 0; i < s.length; i++) {
            var c = s.charCodeAt(i);
            var x=a^c; a = (((x & 65535)*16777619)+(((x>>>16)*403)&65535)*65536)>>>0;
            b = ((b * 33) ^ c) >>> 0;
        }
        return s.length + ':' + a.toString(16) + ':' + b.toString(16);
    }

    function layoutKey(type, design) {
        if (!design || !Array.isArray(design.steps) || !design.steps.length) return null;
        var tokens=engines.layoutOriginality.orderedTrack(design).map(function(t){
            return (engines.trackLibrary.stationPiece(t.type)?1:t.type)+':'+Number(!!t.lift);
        });
        // Booth's algorithm: circle identity is independent of the chosen station start.
        if(!design.openTrack){
            var twice=tokens.concat(tokens), n=tokens.length, i=0,j=1,k=0;
            while(i<n&&j<n&&k<n){
                var a=twice[i+k],b=twice[j+k];if(a===b){k++;continue;}
                if(a>b){i=i+k+1;if(i===j)i++;}else{j=j+k+1;if(j===i)j++;}
                k=0;
            }
            var at=Math.min(i,j);tokens=twice.slice(at,at+n);
        }
        return type+':'+digest(tokens.join('|')+(design.openTrack?'|open:'+design.operatingMode:'|circuit'));
    }

    function recordFor(type, design) {
        load();
        var key = layoutKey(type, design);
        return key ? memory.layouts[key] || null : null;
    }

    function assess(type, design) {
        if (!state.globalLearning) return {score:0, reject:false, samples:0};
        var a = recordFor(type, design);
        if (!a || !a.n) return {score:0, reject:false, samples:0};
        // Median of actual recorded rating fingerprints, not an invented rating
        // of a novel layout. Detached array; no storage or sample-count changes.
        var observed=Object.keys(a.fingerprints).filter(function(k){return /^\d+:\d+:\d+$/.test(k);}).map(function(k){return k.split(':').map(Number);}).filter(function(r){return r.every(function(v){return Number.isFinite(v)&&v>=0&&v<32767;});});
        observed.sort(function(x,y){return scoreRatings(x)-scoreRatings(y);});
        // A measured good result can contradict a previous stall (trains and
        // operating settings differ), so don't make a whole coaster type illegal.
        return {score:Math.max(-90, Math.min(35, (a.sum / a.n - 55) * .9 - a.bad * 8)),
            // Quality is a graded signal, not a permanent ban after one test.
            // Keep only verified exact physics failures protected;
            // a positive measured result can override. Ratings only rank.
            reject:a.good === 0 && a.physics > 0, samples:a.n, rating:observed.length?observed[Math.floor((observed.length-1)/2)]:null, proven:Object.keys(a.fingerprints).some(function(k){var v=k.split(':').map(Number);return v.length===3&&v[0]>=([4,87,95].indexOf(type)>=0?400:550)&&v[1]<=950&&v[2]<=700;})};
    }

    function scoreRatings(rv) {
        return Math.max(0, Math.min(100, 25 + rv[0] / 10 -
            Math.max(0, rv[1] - 700) / 12 - Math.max(0, rv[2] - 400) / 13));
    }

    function ratingEvidence(rv,physics,legacy,type){
        var hard=!!physics||!!rv&&((rv[1]>1300||rv[2]>1300||legacy&&rv[0]>1300)||rv[0]<250);
        var bad=hard||!!rv&&(rv[0]<(!legacy&&[4,87,95].indexOf(type)>=0?400:450)||rv[1]>1000||rv[2]>750);
        return {hard:hard,bad:bad,score:hard?0:scoreRatings(rv)};
    }

    function rememberMotifs(type, steps, rv, hard, underground, terrainOnly) {
        var table = memory.motifs[type] || (memory.motifs[type] = {});
        var seen = {}, quality = hard ? 0 : scoreRatings(rv);
        // Keep local, reusable geometry chunks; not a whole copied ride. The
        // native descriptor/macro validator will decide whether they can be used.
        var considered=0;
        for (var i = 0; i < steps.length && considered<100; i+=Math.max(1,Math.floor(steps.length/80))) {
            for (var len = 3; len <= 8 && i + len <= steps.length; len++) {
                var chunk = steps.slice(i, i + len);
                if (chunk.some(function(t){return t.lift || engines.trackLibrary.stationPiece(t.type);})) continue;
                var seq = chunk.map(function(t){return t.type;});
                if (seq.every(function(t){return t === 0;}) ||
                    seq.filter(function(t){return t !== 0;}).length < 2) continue;
                var first = engines.trackGeometry.descriptor(seq[0]), last = engines.trackGeometry.descriptor(seq[seq.length - 1]);
                if (!first || !last || (first.beginDirection & 4) || (last.endDirection & 4) ||
                    first.beginBank || last.endBank || first.beginSlope || last.endSlope) continue;
                var key = seq.join(',');
                if (seen[key]) continue;
                seen[key] = true; considered++;
                var t = table[key] || (table[key] = {seq:seq,n:0,sum:0,bad:0,underground:0});
                if (!terrainOnly || !t.n) {t.n++; t.sum += quality; if (hard) t.bad++;}
                if (underground && chunk.some(function(s){return s.observedUnderground;})) t.underground++;
            }
        }
        // Only the motif *working set* is capped. Exact design outcomes never expire.
        var keys = Object.keys(table);
        if (keys.length > 180) {
            keys.sort(function(a,b){return motifRank(table[b]) - motifRank(table[a]);});
            keys.slice(180).forEach(function(k){delete table[k];});
        }
        return Object.keys(seen).filter(function(k){return !!table[k];});
    }

    function motifRank(t) {
        return t.sum / Math.max(1,t.n) - t.bad * 14 + Math.min(t.n,5) * 2 + Math.min(t.underground,3) * 3;
    }

    function record(type, design, rv, options) {
        if (!state.globalLearning || state.dry || !engines.lifecycle.supported()) return false;
        options = options || {};
        var kind = engines.inventory.catalogKind(type);
        if (!kind || kind.cat !== 'rollercoaster') return false;
        var key = layoutKey(type, design);
        if (!key || !rv && !options.physics) return false;
        if (rv && (!Array.isArray(rv) || rv.length !== 3 || rv.some(function(x){return !Number.isFinite(x) || x < 0 || x >= 32767;}))) return false;
        load();
        if(locked)return false;
        var a = memory.layouts[key] || (memory.layouts[key] = {n:0,sum:0,bad:0,hard:0,good:0,physics:0,fingerprints:{},source:{}});
        // Only universally poor measurements or explicit native speed failure
        // are hard evidence; profitability and local land/support aren't.
        var result=ratingEvidence(rv,options.physics,false,type),hard=result.hard,bad=result.bad;
        var sample = options.physics ? 'physics' : rv.join(':');
        // Enrich existing records as soon as their native geometry is seen again.
        // Old backups preserve all ratings/motifs even without the new field.
        var geom=rv&&engines.coasterEngineering.features(design), enriched=false;
        if(geom&&!a.geometry){a.geometry=geom.slice();enriched=true;}
        // One result per geometry + real rating tuple across reloads.
        if (a.fingerprints[sample]) {
            if(rv && options.underground && !a.fingerprints['terrain:'+sample]){
                a.fingerprints['terrain:'+sample]=true;
                rememberMotifs(type,design.steps,rv,hard,true,true);
                dirty=true;revision++;flush();
                return true;
            }
            if(enriched){dirty=true;revision++;flush();return true;}
            return false;
        }
        if(options.underground)a.fingerprints['terrain:'+sample]=true;
        a.fingerprints[sample] = true;
        a.n++; a.sum += result.score;
        if (bad) a.bad++; else a.good++;
        if (hard) a.hard++;
        if (options.physics) a.physics++;
        var source = options.source || 'ai'; a.source[source] = (a.source[source] || 0) + 1;
        memory.observations++;
        var observedKeys = rv ? rememberMotifs(type, design.steps, rv, hard, options.underground) : [];
        dirty = true; revision++;
        flush();
        engines.learningTrace.observe(type,key,observedKeys,source);
        return true;
    }

    // Telemetry is an optional schema-1 extension, transported with the existing backup.
    function recordTelemetry(type,design,row){
        if(!state.globalLearning||!state.liveTelemetry||(!state.observeTracks&&row.source!=='ai'&&row.source!=='ai-native')||state.dry||!engines.lifecycle.supported())return false;
        var kind=engines.inventory.catalogKind(type),key=layoutKey(type,design);
        if(!kind||kind.cat!=='rollercoaster'||!key)return false;
        load();if(locked)return false;
        var data=memory.telemetry||engines.telemetryMemory.empty();
        if(!engines.telemetryMemory.upsert(data,key+':'+row.mode+':'+(row.complete?'c':'f'),row))return false;
        memory.telemetry=data;dirty=true;revision++;flush();return true;
    }

    function telemetryScore(type,design){
        if(!state.globalLearning||!state.useTelemetry)return 0;
        load();if(locked||!memory.telemetry)return 0;
        return engines.telemetryBias.score(memory.telemetry,type,design,layoutKey(type,design),revision);
    }

    function motifs(type) {
        if (!state.globalLearning) return [];
        load();
        var table = memory.motifs[type] || {};
        return Object.keys(table).map(function(k){return table[k];})
            .filter(function(t){return t.n && t.bad < t.n && t.sum/t.n >= 50;})
            .sort(function(a,b){return motifRank(b)-motifRank(a);}).slice(0,12);
    }

    function motifBias(type, steps, report) {
        if (!state.globalLearning || !steps || steps.length < 3) return 0;
        load(); var table = memory.motifs[type]; if (!table) return 0;
        var score = 0, used = {};
        for (var i=0;i<steps.length;i++) {
            // Bounded matching: a single best matching motif at each starting piece.
            var seq = [], best = 0, selected = null;
            for (var j=i;j<Math.min(steps.length,i+8);j++) {
                if (steps[j].lift || engines.trackLibrary.stationPiece(steps[j].type)) break;
                seq.push(steps[j].type);
                if (seq.length<3) continue;
                var key=seq.join(','), t=table[key];
                if (!t || used[key]) continue;
                var quality=t.sum/Math.max(1,t.n);
                var b=Math.max(-8,Math.min(10,(quality-55)*.25 - t.bad*2));
                if (Math.abs(b)>Math.abs(best)){best=b;if(report)selected={seq:key,quality:quality,samples:t.n,bias:b,start:i};}
                used[key]=true;
            }
            score+=best;
            if(report&&selected)report.push(selected);
        }
        return Math.max(-35,Math.min(65,score));
    }

    function summary() {
        if (!state.globalLearning) return 'Global learning OFF';
        load();
        if(locked)return 'Global learning protected: incompatible or unreadable storage';
        var keys=Object.keys(memory.layouts), bad=0;
        keys.forEach(function(k){if(memory.layouts[k].hard && !memory.layouts[k].good)bad++;});
        return 'Global learning: '+keys.length+' layouts | '+bad+' hard rejects | '+memory.observations+' results'+(memory.telemetry?' | '+Object.keys(memory.telemetry.records).length+' live runs':'')+(error?' | storage unavailable':'');
    }

    return Object.freeze({load:load,flush:flush,layoutKey:layoutKey,recordTelemetry:recordTelemetry,telemetryScore:telemetryScore,assess:assess,record:record,motifs:motifs,motifBias:motifBias,summary:summary,snapshot:snapshot,commitSnapshot:commitSnapshot,ratingEvidence:ratingEvidence,motifRank:motifRank,get revision(){return revision;}});
}
