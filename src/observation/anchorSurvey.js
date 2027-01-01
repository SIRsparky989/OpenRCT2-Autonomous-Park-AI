/*
 * Autonomous Park AI v0.22.0 – observation/anchorSurvey
 * Owns anchor survey responsibilities.
 * Explicit dependencies: buildVolume, coordinates, mapSurvey, pathGeometry
 * Private variables and functions remain in this motor closure.
 */
function createAnchorSurveyMotor(engines, registerInitializer) {
    "use strict";

    // Score local open directions cheaply while the existing map-slice work budget
    // is active. Prefer frontier anchors over congested entrance paths, and mix in
    // rotating sectors so a high-scoring shore cannot starve the rest of the map.
    function surveyBudget(total, quick, profile, misses){
        return Math.min(total, quick ? 64:Math.min(1024, [256, 384, 512][profile] + Math.min(512, misses * 128)));
    }

    function anchorSpaceScore(a){
        var best = 0, open = 0;
        for (var d = 0; d < 4; d++){
            var p = engines.coordinates.add(a, d);
            if (!engines.pathGeometry.safePath(p, a.z, a, [], true))continue;
            open++;
            var score = 4, g = engines.mapSurvey.surface(engines.mapSurvey.elements(p.x, p.y));
            if (g && g.waterHeight > 0 && g.hasOwnership)score += 2;
            var q = engines.coordinates.add(p, d);
            if (engines.pathGeometry.safePath(q, a.z, p, [p], true)){
                score += 4;
                for (var side = 1; side <= 3; side += 2){
                    var r = engines.coordinates.add(q, (d + side) % 4);
                    if (engines.buildVolume.districtSpace(r, a.z))score += 2;
                }
                if (engines.buildVolume.districtSpace(engines.coordinates.add(q, d), a.z))score += 2;
            }
            best = Math.max(best, score);
        }
        return best + open;
    }

    function prioritizeAnchors(scan, cycle, misses){
        if (scan.length < 2)return scan.slice();
        var rotated = scan.slice(), off = ((Math.max(0, cycle - 1)) * 5) % rotated.length;
        rotated = rotated.slice(off).concat(rotated.slice(0, off));
        var ranked = rotated.slice().sort(function(a, b){
            return (b.roomScore || 0) - (a.roomScore || 0);
        }), first = [], rest = [], sectors = {};
        ranked.forEach(function(a){
            var k = Math.floor(a.x / 12) + ':' + Math.floor(a.y / 12) + ':' + a.z;
            if (sectors[k])rest.push(a); else {
                sectors[k] = true;
                first.push(a);
            }
        });
        // Every third unsuccessful search starts from the rotating set; otherwise
        // prefer independent frontiers in different sectors, even on large maps.
        if (misses >= 2 && misses % 3 === 2 && rotated[0] !== first[0]){
            var alternate = rotated[0];
            return [alternate].concat(first, rest).filter(function(a, i){
                return i === 0 || a !== alternate;
            });
        }
        return first.concat(rest);
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        anchorSpaceScore: anchorSpaceScore,
        prioritizeAnchors: prioritizeAnchors,
        surveyBudget: surveyBudget
    });
}
