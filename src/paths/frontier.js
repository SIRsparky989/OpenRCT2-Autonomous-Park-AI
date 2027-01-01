/*
 * Autonomous Park AI v0.22.0 – paths/frontier
 * Owns frontier responsibilities.
 * Explicit dependencies: coordinates, pathGeometry, rideAccess, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createFrontierMotor(engines, registerInitializer) {
    "use strict";

    // Keep at least one open single-width corridor after construction, rather than enclosing the main path.
    function futureFrontier(site, z){
        if (site.frontier !== undefined)return site.frontier;
        if (site.compact){
            var roots = [site.anchor].concat(site.paths.filter(function(t){
                return !t.queue;
            }).map(function(t){
                return t.p;
            })), used = site.paths.map(function(t){
                return t.p;
            }), blocked = site.footprint.concat([site.en, site.ex]);
            for (var i = 0; i < roots.length; i++)for (var d = 0; d < 4; d++){
                var p = engines.coordinates.add(roots[i], d);
                if (!engines.coordinates.contains(blocked, p) && !engines.coordinates.contains(used, p) && engines.pathGeometry.safePath(p, z, roots[i], used, true))return site.frontier = 1;
            }
            return site.frontier = 0;
        }
        var paths = site.paths.map(function(s){
            return s.p;
        }), forbidden = site.footprint.concat(site.en ? [site.en, site.ex]:[]), w = engines.workScheduler.workCell("frontier:" + engines.coordinates.key(site.origin) + ":" + site.dir + ":" + z + ":" + engines.workScheduler.tileListKey(paths)), roots = w.roots;
        if (!roots){
            roots = w.roots = [site.anchor];
            site.paths.forEach(function(s){
                if (!s.queue)roots.push(s.p);
            });
        }
        // Existing connected path near the project can also provide a future branch.
        for (var q = w.q || 0; q < 49; q++){
            w.q = q;
            engines.workScheduler.workCheck();
            var x = site.anchor.x - 3 + Math.floor(q / 7), y = site.anchor.y - 3 + q % 7;
            var p = {x:x, y:y};
            if (!engines.coordinates.contains(roots, p) && engines.pathGeometry.normal(p, z) && engines.rideAccess.connected(site.anchor, p, z))roots.push(p);
            w.q = q + 1;
        }
        var best = w.best || 0;
        for (var index = w.index || 0; index < roots.length * 4; index++){
            w.index = index;
            engines.workScheduler.workCheck();
            var i = Math.floor(index / 4), d = index % 4;
            var prev = roots[i], planned = paths.slice(), n = 0;
            for (var k = 1; k <= 4; k++){
                var p = engines.coordinates.add(roots[i], d, k);
                if (engines.coordinates.contains(forbidden, p) || engines.coordinates.contains(planned, p) || (site.en && (engines.coordinates.dist(p, site.en) === 1 || engines.coordinates.dist(p, site.ex) === 1)) || !engines.pathGeometry.safePath(p, z, prev, planned, true))break;
                planned.push(p);
                prev = p;
                n++;
            }
            if (n > best)best = n;
            w.best = best;
            w.index = index + 1;
            if (best === 4){
                site.frontier = best;
                return best;
            }
        }
        site.frontier = best;
        return best;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        futureFrontier: futureFrontier
    });
}
