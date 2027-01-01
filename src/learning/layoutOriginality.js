/*
 * Autonomous Park AI v0.22.0 – learning/layoutOriginality
 * Owns layout originality responsibilities.
 * Explicit dependencies: coordinates, courseQuality, failedFamilies, inventory, parkState
 * Private variables and functions remain in this motor closure.
 */
function createLayoutOriginalityMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var mirrorTypes;
    var layoutRevision;

    function layoutSimilarity(a, b){
        if (!a || !b)return 0;
        var overlap = 0;
        Object.keys(a.hist || {}).forEach(function(k){
            overlap += Math.min(a.hist[k], (b.hist || {})[k] || 0);
        });
        var sameTurns = a.turns === b.turns || a.turns === b.turns.replace(/L|R/g, function(c){
            return c === 'L' ? 'R':'L';
        });
        return Math.min(1, overlap * .65 + (sameTurns ? .25:0) + (a.oval && b.oval ? .10:0));
    }

    function trackSignature(type, steps){
        var hash = 2166136261;
        steps.forEach(function(t){
            hash = ((hash ^ t.type) * 16777619) >>> 0;
        });
        return 'free-' + type + '-' + hash.toString(16);
    }

    function orderedTrack(d){
        var steps = d.steps || [];
        return d.openTrack && d.frontCount < steps.length ? steps.slice(d.frontCount).concat(steps.slice(0, d.frontCount)):steps;
    }

    function layoutTokens(d, mirror){
        var steps = orderedTrack(d), out = [];
        if (!steps.length)return out;
        var first = steps[0], rot = (4 - first.dir) % 4;
        for (var i = 0; i < steps.length; i++){
            var t = steps[i], n = d.openTrack && i === steps.length - 1 ? t:steps[(i + 1) % steps.length], v = engines.coordinates.rotate({x:n.x - t.x, y:n.y - t.y}, rot), dir = (t.dir - first.dir + 4) % 4;
            out.push([mirror && mirrorTypes[t.type] !== undefined ? mirrorTypes[t.type]:t.type, t.lift ? 1:0, v.x, mirror ? - v.y:v.y, n.z - t.z, mirror ? (4 - dir) % 4:dir].join(':'));
        }
        if (d.openTrack)out.push('mode:' + d.operatingMode);
        return out;
    }

    function layoutMetrics(d){
        var m = d.metrics || (d.metrics = engines.courseQuality.designMetrics(d));
        if (!m.sequence){
            var a = layoutTokens(d, false), b = layoutTokens(d, true);
            m.sequence = a;
            m.mirror = b;
            m.canonical = [a.join('|'), b.join('|')].sort()[0];
        }
        return m;
    }

    function sequenceSimilarity(a, b){
        if (!a || !b || !a.length || !b.length)return 0;
        var size = Math.max(a.length, b.length);
        if (Math.abs(a.length - b.length) > size * .15)return 0;
        // Bounded edit distance: only similarities at or above 85% need exact calculation.
        var limit = Math.floor(size * .15 + 1e-8), prev = new Int32Array(b.length + 2), cur = new Int32Array(b.length + 2), i, j, inf = limit + 1;
        for (j = 0; j <= b.length; j++)prev[j] = j <= limit ? j:inf;
        for (i = 1; i <= a.length; i++){
            var lo = Math.max(1, i - limit), hi = Math.min(b.length, i + limit);
            cur[0] = i <= limit ? i:inf;
            cur[lo - 1] = lo === 1 ? cur[0]:inf;
            var rowMin = cur[lo - 1];
            for (j = lo; j <= hi; j++){
                cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0:1));
                rowMin = Math.min(rowMin, cur[j]);
            }
            if (rowMin > limit)return 0;
            cur[hi + 1] = inf;
            var tmp = prev;
            prev = cur;
            cur = tmp;
        }
        var distance = prev[b.length];
        return distance <= limit ? 1 - distance / size:0;
    }

    function compareLayouts(type, d, m){
        var rev = (layoutRevision[type] || 0) + ':' + engines.failedFamilies.failedFamilyRevision + ':' + Number(state.globalLearning) + ':' + engines.globalMemory.revision;
        var cached=d.library&&d._comparison&&d._comparison.revision===rev;
        var result=cached?d._comparison.result:compareLayoutsUncached(type,d,m);
        if(result.globalRejected)engines.learningDecisionAudit.note(type,d,'reject','exact globally failed test');
        else if(result.exact)engines.learningDecisionAudit.note(type,d,'reject','exact rejected/used geometry');
        else {
            if(result.failedFamily)engines.learningDecisionAudit.note(type,d,'penalty','same-type failed family');
            if(result.near)engines.learningDecisionAudit.note(type,d,'penalty','similar previous layout');
            engines.learningDecisionAudit.note(type,d,'eligible','alternate geometry');
        }
        if (d.library&&!cached)Object.defineProperty(d, '_comparison', {value:{revision:rev, result:result}, writable:true, configurable:true, enumerable:false});
        return result;
    }

    function compareLayoutsUncached(type, d, m){
        var archive = state.designArchive[type] || [], sim = 0, exact = false, near = false, compared = Object.create(null);
        function compare(signature, old){
            if (exact)return;
            if (m.canonical && old && old.canonical ? old.canonical === m.canonical : signature === d.signature){
                exact = true;
                sim = 1;
                return;
            }
            if (!old)return;
            var ck = old.canonical || signature;
            if (compared[ck])return;
            compared[ck] = true;
            var ordered = old.sequence ? Math.max(sequenceSimilarity(m.sequence, old.sequence), sequenceSimilarity(m.sequence, old.mirror)):0;
            var heuristic = layoutSimilarity(m, old);
            near = near || ordered >= .85 || (!old.sequence && heuristic >= .85) || (m.oval && old.oval && heuristic >= .85);
            sim = Math.max(sim, ordered, heuristic);
        }
        var kind = engines.inventory.catalogKind(type);
        if(kind && kind.cat==='rollercoaster' && engines.globalMemory.assess(type,d).reject)return {exact:false, similarity:1, near:true, globalRejected:true};
        var rejected = state.rejectedLayouts[type] || {}, seen = state.seenLayouts[type] || {};
        // Old signatures do not encode chain flags. Prefer archived canonical
        // geometry when available; retain signature-only legacy protection.
        var canonicalKnown=archive.some(function(a){return a.signature===d.signature&&a.metrics&&a.metrics.canonical;});
        if ((!canonicalKnown&&(rejected[d.signature]||seen[d.signature])) || (m.canonical && (rejected[m.canonical] || seen[m.canonical])))return {exact:true, similarity:1, near:true};
        var familyRisk=!!(kind && kind.cat === 'rollercoaster' && engines.failedFamilies.failedFamilyMatch(type,d,m));
        archive.forEach(function(a){
            compare(a.signature, a.metrics);
        });
        Object.keys(state.ownedRides).forEach(function(id){
            var a = state.ownedRides[id];
            if (!exact && a.type === type && a.design)compare(a.design.signature, layoutMetrics(a.design));
        });
        return {exact:exact, similarity:sim, near:near, failedFamily:familyRisk};
    }

    function originality(type, d, m){
        return Math.round(100 * (1 - compareLayouts(type, d, layoutMetrics(d)).similarity));
    }

    function rememberLayout(type, d){
        if (!d)return;
        layoutRevision[type] = (layoutRevision[type] || 0) + 1;
        var m = layoutMetrics(d), a = state.designArchive[type] || (state.designArchive[type] = []), seen = state.seenLayouts[type] || (state.seenLayouts[type] = {});
        seen[d.signature] = true;
        if (m.canonical)seen[m.canonical] = true;
        var old = a.filter(function(x){
            return x.signature === d.signature && (!x.metrics || !x.metrics.canonical || x.metrics.canonical===m.canonical);
        })[0];
        if (old){
            old.metrics = m;
            return;
        }
        if (!a.some(function(x){
            return x.metrics && x.metrics.canonical === m.canonical;
        })){
            a.push({signature:d.signature, metrics:m});
            if (a.length > 64)a.shift();
        }
    }

    function rejectLayout(type, d){
        if (!d)return;
        var m = layoutMetrics(d), a = state.rejectedLayouts[type] || (state.rejectedLayouts[type] = {});
        a[d.signature] = true;
        if (m.canonical)a[m.canonical] = true;
        rememberLayout(type, d);
        var k = engines.inventory.catalogKind(type);
        if (k && k.cat === 'rollercoaster' && !d.openTrack)engines.failedFamilies.rememberFailedFamily(type, d.signature, m);
    }

    function creativityText(m, o){
        var c = m.course;
        return 'complexity ' + m.complexity + '/100 | originality ' + o + '/100 | L/R ' + m.left + '/' + m.right + ' | peaks ' + m.peaks + ' | crossings ' + m.crossings + (c ? ' | real drops ' + c.substantial + '/' + c.drops + ' | gravity climbs ' + c.gravityRises + ' | real corners ' + c.actualTurns + ' | lift groups ' + c.liftGroups + ' | diagonal ' + (c.diagonal || 0):'') + (m.oval ? ' | simple oval':'');
    }

    // Ordered track geometry: translation, rotation and reflection do not make a new design.
    registerInitializer(295, function () {
        mirrorTypes = {};
    });

    registerInitializer(296, function () {
        [[16, 17], [18, 19], [20, 21], [22, 23], [32, 33], [38, 39], [40, 41], [42, 43], [44, 45], [50, 51], [58, 59], [60, 61], [87, 88], [89, 90], [183, 184], [185, 186], [271, 272], [273, 274], [275, 276], [277, 278]].forEach(function(p){
            mirrorTypes[p[0]] = p[1];
            mirrorTypes[p[1]] = p[0];
        });
    });

    registerInitializer(339, function () {
        layoutRevision = {};
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        compareLayouts: compareLayouts,
        creativityText: creativityText,
        layoutMetrics: layoutMetrics,
        get layoutRevision() { return layoutRevision; },
        set layoutRevision(value) { layoutRevision = value; },
        orderedTrack: orderedTrack,
        originality: originality,
        rejectLayout: rejectLayout,
        rememberLayout: rememberLayout,
        trackSignature: trackSignature
    });
}
