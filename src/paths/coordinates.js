/*
 * Autonomous Park AI v0.22.0 – paths/coordinates
 * Owns coordinates responsibilities.
 * Explicit dependencies: circuitDesign, config, designCache
 * Private variables and functions remain in this motor closure.
 */
function createCoordinatesMotor(engines, registerInitializer) {
    "use strict";

    var geometry;

    function add(p, d, n) {
        return {x:p.x + engines.config.DIRS[d][0] * (n || 1), y:p.y + engines.config.DIRS[d][1] * (n || 1)};
    }

    function same(a, b) {
        return a.x === b.x && a.y === b.y;
    }

    function rev(d) {
        return (d + 2) % 4;
    }

    function shape(piece) {
        var a = [], x, y;
        function rect(x0, x1, y0, y1){
            for (x = x0; x <= x1; x++)for (y = y0; y <= y1; y++){
                var ds = [];
                if (x === x0)ds.push(0);
                if (y === y1)ds.push(1);
                if (x === x1)ds.push(2);
                if (y === y0)ds.push(3);
                a.push({x:x, y:y, ds:ds});
            }
        }
        if (piece === 1001){
            var design = engines.designCache.activeDesign || engines.circuitDesign.circuit();
            return design ? design.foot:[];
        }
        if (piece === 266)rect( - 1, 1, - 1, 1);
        else if (piece === 258)rect(0, 1, 0, 1);
        else if (piece === 259)rect(0, 3, 0, 3);
        else if (piece === 260)rect(0, 1, 0, 3);
        else if (piece === 257 || piece === 261 || piece === 263 || piece === 265){
            for (x = - 2; x <= (piece === 261 ? 2:1); x++){
                var ds = [];
                if (x === 0 || x === - 1 || (piece === 261 && x === 1))ds = piece === 263 ? [1]:[1, 3];
                if (piece === 265){
                    ds = [1, 3];
                    if (x === - 2)ds.push(0);
                    if (x === 1)ds.push(2);
                }
                a.push({x:x, y:0, ds:ds});
            }
        }
        return a;
    }

    function rotate(p, d){
        var x = p.x, y = p.y;
        while (d--){
            var t = x;
            x = y;
            y = - t;
        }
        return {x:x, y:y};
    }

    function key(p){
        return p.x + ',' + p.y;
    }

    function contains(arr, p){
        return arr.some(function(q){
            return same(q, p);
        });
    }

    function direction(a, b){
        for (var i = 0; i < 4; i++)if (same(add(a, i), b))return i;
        return - 1;
    }

    function dist(a, b){
        return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    }

    function variants(piece, d){
        var k = piece + ':' + d + (piece === 1001 && engines.designCache.activeDesign ? ':' + engines.designCache.activeDesign.signature:'');
        if (geometry[k])return geometry[k];
        var out = [], base = shape(piece);
        for (var rot = 0; rot < 4; rot++){
            var f = base.map(function(t){
                var r = rotate(t, rot);
                r.ds = t.ds.map(function(v){
                    return (v + rot) % 4;
                });
                r.z = t.z || 0;
                return r;
            });
            for (var i = 0; i < f.length; i++)if (f[i].ds.indexOf(rev(d)) >= 0){
                var a = f[i], ports = [];
                f.forEach(function(b){
                    b.ds.forEach(function(outward){
                        if (b !== a || outward !== rev(d))ports.push({x:b.x - a.x, y:b.y - a.y, inward:rev(outward)});
                    });
                });
                ports.sort(function(a, b){
                    function rank(v){
                        return v.inward === d && Math.abs(v.x) + Math.abs(v.y) === 2 ? 0:v.inward === d && Math.abs(v.x) + Math.abs(v.y) > 2 ? 1:v.inward !== d ? 2:3;
                    }
                    return rank(a) - rank(b);
                });
                out.push({dir:rot, origin:{x: - a.x, y: - a.y}, foot:f.map(function(b){
                        return {x:b.x - a.x, y:b.y - a.y, z:b.z};
                    }), ports:ports});
            }
        }
        if (piece === 1001 && Object.keys(geometry).length > 96){
            Object.keys(geometry).filter(function(a){
                return a.indexOf("1001:") === 0;
            }).slice(0, 32).forEach(function(a){
                delete geometry[a];
            });
        }
        geometry[k] = out;
        return out;
    }

    function translated(a, b){
        return {x:a.x + b.x, y:a.y + b.y};
    }

    registerInitializer(371, function () {
        geometry = {};
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        add: add,
        contains: contains,
        direction: direction,
        dist: dist,
        get geometry() { return geometry; },
        set geometry(value) { geometry = value; },
        key: key,
        rev: rev,
        rotate: rotate,
        same: same,
        shape: shape,
        translated: translated,
        variants: variants
    });
}
