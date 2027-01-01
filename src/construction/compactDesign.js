/*
 * Autonomous Park AI v0.22.0 – construction/compactDesign
 * Owns compact design responsibilities.
 * Explicit dependencies: config, constructionCosts, coordinates, courseQuality, designShortlist, layoutOriginality, nativeCapabilities, parkState, physics, scenario, trackGeometry, trackMacros, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createCompactDesignMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var compactDesignCache;

    // A small bounded *procedural* design family, independent of the imported
    // library and the long-running free-form beam. Both the pieces and all occupied
    // voxels come from native track descriptors; an unclosed/colliding/stalling
    // candidate is never returned. Preserve specialist (inversion/drop) profiles.
    function compactProceduralAllowed(kind){
        return !!(kind && kind.advanced && kind.cat === 'rollercoaster' && state.trackSource !== 1 && engines.nativeCapabilities.nativeCapability(kind.type) && engines.nativeCapabilities.nativeCapability(kind.type).circuit && engines.nativeCapabilities.nativeTurns(kind, false) && [1, 0, 6, 4, 9, 12, 10, 15].every(function(t){
            return engines.nativeCapabilities.nativePieceAllowed(kind, t, [6, 4, 9].indexOf(t) >= 0);
        }));
    }

    function compactCreativeLayout(kind, recipe){
        if (!compactProceduralAllowed(kind))return null;
        var pr = engines.trackGeometry.trackProfile(kind.type), station = recipe.station, h = recipe.h, hand = recipe.hand || 0,
        pair = engines.nativeCapabilities.nativeTurns(kind, recipe.tight), l = pair[hand ? 1:0], r = pair[hand ? 0:1];
        var n = {x:0, y:0, d:0, h:0, used:{}, steps:[], foot:[], names:[], value:0, energy:0};
        function addMacro(m){
            if (n)n = engines.nativeCapabilities.nativeMacroAllowed(kind, m) ? engines.trackGeometry.nextTrack(n, m):null;
        }
        function straight(len){
            if (len > 0)addMacro(engines.trackGeometry.macro(Array(len).fill(0), [], 'straight ' + len, 0));
        }
        function gravityReturn(len){
            if (!n || !recipe.airtime){
                straight(len);
                return;
            }
            for (var hh = Math.min(3, Math.floor((len - 4) / 2)); hh >= 1; hh--){
                var am = engines.trackMacros.airtimeMacro(hh), remain = len - am.seq.length;
                if (remain < 0)continue;
                var m = engines.trackGeometry.macro(am.seq.concat(Array(remain).fill(0)), [], 'gravity return ' + hh, 9), v = engines.nativeCapabilities.nativeMacroAllowed(kind, m) ? engines.trackGeometry.nextTrack(n, m):null;
                if (v && v.x === n.x + engines.config.DIRS[n.d][0] * len && v.y === n.y + engines.config.DIRS[n.d][1] * len && v.h === n.h && v.d === n.d && engines.physics.coasterPhysics({steps:v.steps}).ok){
                    n = v;
                    return;
                }
            }
            straight(len);
        }
        function corner(side){
            if (recipe.bank && pr.bank && side % 2 === 0 && engines.nativeCapabilities.nativeMacroAllowed(kind, engines.trackGeometry.macro(hand ? [19, 45, 21]:[18, 44, 20], [], 'banked corner', 7)))addMacro(engines.trackGeometry.macro(hand ? [19, 45, 21]:[18, 44, 20], [], 'banked corner', 7));
            else addMacro(engines.trackGeometry.macro([l], [], 'corner', 1));
        }
        function jog(){
            if (recipe.sbend)addMacro(engines.trackGeometry.macro([hand ? 39:38], [], 'S bend', 5));
            else {
                addMacro(engines.trackGeometry.macro([r], [], 'counterturn', 2));
                straight(recipe.offset);
                addMacro(engines.trackGeometry.macro([l], [], 'return turn', 2));
            }
        }
        var climb = [6].concat(Array(h).fill(4), [9]), drop = [12].concat(Array(h).fill(10), [15]);
        for (var side = 0; side < 4 && n; side++){
            if (side === 0){
                addMacro(engines.trackGeometry.macro(Array(station).fill(1), [], 'station', 0));
                straight(recipe.extra);
                jog();
            }
            if (side === 2){
                straight(station + recipe.extra);
                jog();
            }
            if (side === 1){
                if (recipe.split)addMacro(engines.trackGeometry.macro(climb, climb.map(function(t, i){
                    return i;
                }), 'compact lift', 8)); else addMacro(engines.trackMacros.hillMacro(h));
            }
            if (side === 3){
                if (recipe.split)addMacro(engines.trackGeometry.macro(drop, [], 'compact descent', 8)); else gravityReturn(2 * h + 5);
            }
            corner(side);
        }
        if (!n || n.x || n.y || n.d || n.h || n.bank || n.slope)return null;
        var byTile = {}, foot = [];
        n.foot.forEach(function(f){
            var k = engines.coordinates.key(f), old = byTile[k];
            if (!old){
                old = {x:f.x, y:f.y, z:f.z, ds:f.ds.slice()};
                byTile[k] = old;
                foot.push(old);
            }else{
                old.z = Math.min(old.z, f.z);
                old.ds = old.ds.concat(f.ds.filter(function(d){
                    return old.ds.indexOf(d) < 0;
                }));
            }
        });
        var d = {signature:engines.layoutOriginality.trackSignature(kind.type, n.steps), steps:n.steps, foot:foot, decor:[], a:0, b:0, station:station, form:1, hill:h, height:Math.max.apply(null, foot.map(function(f){
                return f.z;
            })), wide:l === 42 || l === 43, special:0, inversions:0, banked:n.steps.filter(function(t){
                return [22, 23, 44, 45].indexOf(t.type) >= 0;
            }).length, free:true, compactCreative:true, features:n.names, searchStates:1};
        var ph = engines.physics.coasterPhysics(d), m = engines.courseQuality.designMetrics(d);
        // Legal closed geometry can be tested regardless of estimated shape/drop.
        d.physics = ph;
        d.metrics = engines.layoutOriginality.layoutMetrics(d);
        if (!engines.courseQuality.enforceCourse(kind, d))return null;
        return d;
    }

    // A six-corner concave circuit has a real reverse-hand corner, not an
    // S-decorated oval. Solve native corner displacement and straight lengths
    // in the actual geometry, keeping the station on the unobstructed outer edge.
    function compactConcaveLayout(kind, recipe){
        if (!compactProceduralAllowed(kind))return null;
        var station = recipe.station, pair = engines.nativeCapabilities.nativeTurns(kind, recipe.tight);
        if (!pair)return null;
        var l = pair[recipe.hand ? 1:0], r = pair[recipe.hand ? 0:1], turns = [l, l, l, r, l, l], d = 0, dx = 0, dy = 0, dirs = [],cornerMacros=[];
        var pr=engines.trackGeometry.trackProfile(kind.type);
        function node(direction){
            return {x:0, y:0, d:direction, h:0, used:{}, steps:[], foot:[], names:[], value:0, energy:100};
        }
        for (var i = 0; i < turns.length; i++){
            dirs.push(d);
            var m=engines.trackGeometry.macro([turns[i]], [], 'corner', 2);
            if(recipe.bank&&pr.bank){
                var left=(turns[i]===pair[0]),b=engines.trackGeometry.macro(left?[18,44,20]:[19,45,21],[],'banked concave turn',7);
                if(engines.nativeCapabilities.nativeMacroAllowed(kind,b))m=b;
            }
            cornerMacros.push(m);
            var corner = engines.trackGeometry.nextTrack(node(d), m);
            if (!corner)return null;
            dx += corner.x;
            dy += corner.y;
            d = corner.d;
        }
        if (d !== 0)return null;
        var lift = engines.trackMacros.hillMacro(recipe.h), air = engines.trackMacros.airtimeMacro(recipe.airHeight || 1), hills = [lift, air], lengths = [station + lift.seq.length, air.seq.length, recipe.offset || 0, 0, 0, recipe.extra || 0];
        for (i = 0; i < 6; i++){
            dx += engines.config.DIRS[dirs[i]][0] * lengths[i];
            dy += engines.config.DIRS[dirs[i]][1] * lengths[i];
        }
        // Opposite runs may be divided either side of the concave notch.
        function extend(x, y){
            var slots = [];
            dirs.forEach(function(a, i){
                if (engines.config.DIRS[a][0] === x && engines.config.DIRS[a][1] === y)slots.push(i);
            });
            return slots;
        }
        function resolve(delta, x, y){
            if (!delta)return true;
            var ss = extend(x, y);
            if (!ss.length)return false;
            var ct = Math.abs(delta), first = recipe.offset % 2 ? Math.ceil(ct * .65):Math.floor(ct * .35);
            if (ss.length === 1)lengths[ss[0]] += ct; else{
                lengths[ss[0]] += first;
                lengths[ss[1]] += ct - first;
            }
            return true;
        }
        if (!resolve(dx, dx > 0 ? - 1:1, 0) || !resolve(dy, 0, dy > 0 ? - 1:1))return null;
        var n = node(0);
        n.energy = 0;
        function push(m){
            if (n)n = engines.nativeCapabilities.nativeMacroAllowed(kind, m) ? engines.trackGeometry.nextTrack(n, m):null;
        }
        for (i = 0; i < 6 && n; i++){
            var used = 0;
            if (i === 0){
                push(engines.trackGeometry.macro(Array(station).fill(1), [], 'station', 0));
                push(lift);
                used = station + lift.seq.length;
            }
            if (i === 1){
                push(air);
                used = air.seq.length;
            }
            if (lengths[i] > used)push(engines.trackGeometry.macro(Array(lengths[i] - used).fill(0), [], 'contour connector', 0));
            push(cornerMacros[i]);
        }
        if (!n || n.x || n.y || n.h || n.d || n.bank || n.slope)return null;
        var byTile = {}, foot = [];
        n.foot.forEach(function(f){
            var k = engines.coordinates.key(f), old = byTile[k];
            if (!old){
                old = {x:f.x, y:f.y, z:f.z, ds:f.ds.slice()};
                byTile[k] = old;
                foot.push(old);
            }else{
                old.z = Math.min(old.z, f.z);
                old.ds = old.ds.concat(f.ds.filter(function(d){
                    return old.ds.indexOf(d) < 0;
                }));
            }
        });
        var design = {signature:engines.layoutOriginality.trackSignature(kind.type, n.steps), steps:n.steps, foot:foot, decor:[], a:0, b:0, station:station, form:1, hill:recipe.h, height:Math.max.apply(null, foot.map(function(f){
                return f.z;
            })), wide:l === 42 || l === 43, special:0, inversions:0, banked:n.steps.filter(function(t){return [22,23,44,45].indexOf(t.type)>=0;}).length, free:true, compactCreative:!recipe.engineered, engineeringCreative:!!recipe.engineered, concave:true, features:n.names, searchStates:1};
        var ph = engines.physics.coasterPhysics(design);
        if (!engines.courseQuality.enforceCourse(kind, design))return null;
        design.physics = ph;
        design.metrics = engines.layoutOriginality.layoutMetrics(design);
        return design;
    }

    function compactCreativeDesigns(kind, budget){
        if (!compactProceduralAllowed(kind))return [];
        // Alternate narrow/offset and S-shaped profiles, hill arrangement, turn hand,
        // station length and banked corners. Keep the native geometry under the
        // actual per-piece estimate, rather than charging the full reference layout.
        var gentle=engines.scenario.guestPreference().gentle,engineering=engines.coasterEngineering.profile(kind.type),recipes = [], allowS = engines.nativeCapabilities.nativeCapability(kind.type).sbend && engines.nativeCapabilities.nativePieceAllowed(kind, 38, false) && engines.nativeCapabilities.nativePieceAllowed(kind, 39, false);
        for (var i = 0; i < 24; i++){
            var j = i % 12, h = gentle ? 1 + Math.floor(j / 6) : 2 + Math.floor(j / 4), small = j % 4;
            recipes.push({h:h, station:state.profile === 2 ? 3 + j % 3:j >= 8 ? 3:2, hand:Math.floor(j / 2) % 2, extra:j % 3 === 2 ? 1:0, offset:i < 12 ? j % 3 === 0 ? 0:1:j % 3 + 1, split:state.profile !== 2 && i < 12 && small !== 3, airtime:state.profile === 2 || i >= 12 || small === 3, sbend:state.profile !== 2 && allowS && (small === 0 || small === 2), bank:small === 2, tight:small !== 2});
        }
        // Rotate both compact shapes and hill arrangements; a timed-out or rejected
        // site does not turn the entire coaster type off. Memoize each small recipe.
        var results = engines.courseComposer.options(kind,budget), seen = {};
        results.forEach(function(d){seen[d.signature]=true;});
        recipes.slice(0,results.length>=2&&!gentle&&engines.workScheduler.planningWork?6:results.length>=3&&!gentle?8:24).forEach(function(r, i){
            var roomyWood=[52,99,102].indexOf(kind.type)>=0&&!gentle&&!park.getFlag('forbidHighConstruction')&&(park.getFlag('noMoney')||budget>=40000);
            var larger=state.profile===2&&!gentle&&!park.getFlag('forbidHighConstruction')&&(i>=12||roomyWood)&&!engineering.small;
            var target=larger?Math.max(r.h,Math.min(16,Math.ceil(engineering.drop/16)+(i%3)-1)):r.h;
            var air=larger?Math.max(2,Math.min(Math.floor(target*.5),Math.ceil(engineering.second/16))):gentle?1:i%3===0?2:1;
            var id = kind.type + ':' + state.profile + ':' + (gentle?'gentle':'standard') + ':' + i+':'+target+':'+air;
            var d = engines.workScheduler.workOnce('compact-creative:' + id, function(){
                if (!Object.prototype.hasOwnProperty.call(compactDesignCache, id)){
                    if (state.profile === 2 && (i < 12||larger))compactDesignCache[id] = compactConcaveLayout(kind, Object.assign({}, r, {h:target,airHeight:air,engineered:larger,bank:larger})); else compactDesignCache[id] = compactCreativeLayout(kind, r);
                }
                return compactDesignCache[id];
            });
            if (d && !seen[d.signature] && engines.constructionCosts.estimate(kind, d) <= budget){
                seen[d.signature] = true;
                results.push(d);
            }
        });
        return results.sort(function(a, b){
            return (+!!b.composedCourse)-(+!!a.composedCourse)||engines.designShortlist.footprintArea(kind, a) - engines.designShortlist.footprintArea(kind, b) || engines.constructionCosts.estimate(kind, a) - engines.constructionCosts.estimate(kind, b);
        });
    }

    registerInitializer(310, function () {
        compactDesignCache = {};
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        compactCreativeDesigns: compactCreativeDesigns,
        compactProceduralAllowed: compactProceduralAllowed
    });
}
