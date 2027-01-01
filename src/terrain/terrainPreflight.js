/*
 * Autonomous Park AI v0.22.0 – terrain/terrainPreflight
 * Owns terrain preflight responsibilities.
 * Explicit dependencies: actionGateway, mapSurvey, trackTerrain
 * Private variables and functions remain in this motor closure.
 */
function createTerrainPreflightMotor(engines, registerInitializer) {
    "use strict";

    // A small explicit state machine: every selected risky piece gets a native
    // quote before any track execution. Only land-specific rejection enters the
    // repair list; non-land/context-dependent errors are deferred to normal build.
    // Do not assume a quote with an empty ride verifies train physics or connectivity.
    function runTerrainPreflight(trackSteps, driver){
        // Support height depends on the native ride type and the actual
        // ground BELOW water, not just the visible surface. Quote all pieces,
        // starting with the taller spans so an invalid design fails early.
        var probe = trackSteps.filter(function(s){
            return s.terrainParts && s.terrainParts.length;
        }).map(function(s, i){
            var top = s.terrainParts.reduce(function(v, f){
                var g = engines.mapSurvey.surface(engines.mapSurvey.elements(f.p.x, f.p.y));
                return g ? Math.max(v, f.z - g.baseZ):v;
            }, 0);
            return {step:s, span:top, order:i};
        }).sort(function(a, b){
            return b.span - a.span || a.order - b.order;
        }).map(function(a){
            return a.step;
        }), repairs = [], at = 0, repairAt = 0, edits = 0, verifyAt = 0;
        function proceed(fn){
            driver.schedule(fn);
        }
        function quote(step, cb){
            if (!driver.active())return;
            driver.quote(step, function(q){
                if (driver.active())cb(q);
            });
        }
        function inspect(){
            if (!driver.active())return;
            if (at >= probe.length){
                proceed(repair);
                return;
            }
            var step = probe[at++];
            driver.progress('Native track preflight ' + at + '/' + probe.length);
            quote(step, function(q){
                if (!engines.actionGateway.validResult(q) && engines.trackTerrain.trackStructuralError(q)){
                    var candidates = driver.candidates(step, {}, null, q);
                    if (!candidates.length){
                        driver.fail(step, q, engines.trackTerrain.trackSupportError(q)?'native support height exceeds allowed limit before construction; no safe terrain raise':'no safe editable terrain before track construction');
                        return;
                    }
                    repairs.push(step);
                }
                proceed(inspect);
            });
        }
        function repair(){
            if (!driver.active())return;
            if (repairAt >= repairs.length){
                if (edits)proceed(verify); else driver.done(probe.length, edits);
                return;
            }
            var step = repairs[repairAt], tried = {}, mode = null, attempts = 0;
            function retry(){
                if (!driver.active())return;
                driver.progress('Preparing track terrain ' + (repairAt + 1) + '/' + repairs.length);
                quote(step, function(q){
                    if (engines.actionGateway.validResult(q) || !engines.trackTerrain.trackStructuralError(q)){
                        repairAt++;
                        proceed(repair);
                        return;
                    }
                    var candidates = driver.candidates(step, tried, mode, q);
                    if (!candidates.length || attempts >= 8 || edits >= 48){
                        driver.fail(step, q, 'native terrain preparation exhausted');
                        return;
                    }
                    var c = candidates[0];
                    tried[c.tag] = true;
                    mode = c.mode;
                    attempts++;
                    driver.edit(step, c, function(changed){
                        if (!driver.active())return;
                        if (changed)edits++;
                        proceed(retry);
                    });
                });
            }
            retry();
        }
        // A shared footprint or adjacent slope may have changed another piece.
        // Re-query the whole risky set once before placing the first track.
        function verify(){
            if (!driver.active())return;
            if (verifyAt >= probe.length){
                driver.done(probe.length, edits);
                return;
            }
            var step = probe[verifyAt++];
            driver.progress('Verifying prepared terrain ' + verifyAt + '/' + probe.length);
            quote(step, function(q){
                if (!engines.actionGateway.validResult(q) && engines.trackTerrain.trackStructuralError(q)){
                    driver.fail(step, q, 'terrain / supports changed during preparation');
                    return;
                }
                proceed(verify);
            });
        }
        proceed(inspect);
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        runTerrainPreflight: runTerrainPreflight
    });
}
