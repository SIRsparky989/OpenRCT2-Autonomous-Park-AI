/*
 * Autonomous Park AI v0.22.0 – terrain/preparationExecutor
 * Owns preparation executor responsibilities.
 * Explicit dependencies: actionGateway, clearance, coordinates, corridorState, growthMemory, lifecycle, mapSurvey, parkState, reserves, roundMonitor, runtimeJobs, trackTerrain, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createPreparationExecutorMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function runPreparation(plan){
        engines.corridorState.resetCorridor();
        var round = engines.roundMonitor.latestRound(), epoch = state.epoch, generation = state.generation, index = 0, spent = 0, quoted = 0;
        state.busy = true;
        engines.roundMonitor.outcome(round, 'Preparing land');
        engines.roundMonitor.event(round, 'PLAN', plan.label);
        function alive(){
            return epoch === state.epoch && generation === state.generation && state.running && engines.lifecycle.supported() && !context.paused;
        }
        function end(msg, ok){
            if (generation !== state.generation)return;
            state.decision = msg;
            engines.roundMonitor.event(round, ok ? 'OK':'FAILED', msg);
            engines.roundMonitor.outcome(round, ok ? 'Completed':'Preparation interrupted');
            if (!ok)state.prepBlocked[plan.key] = state.cycles + 8;
            engines.lifecycle.finish();
            engines.roundMonitor.log(msg);
        }
        function safe(t){
            var es = engines.mapSurvey.elements(t.p.x, t.p.y), g = engines.mapSurvey.surface(es);
            if (!g || !g.hasOwnership || g.parkFences || g.waterHeight || g.baseZ !== t.oldZ || g.slope !== t.oldSlope || !engines.trackTerrain.terrainSafe(t.p))return false;
            for (var d = 0; d < 4; d++){
                var q = engines.coordinates.add(t.p, d);
                if (engines.mapSurvey.elements(q.x, q.y).some(function(e){
                    return e.type === 'track' || e.type === 'entrance' || e.type === 'wall' || e.type === 'large_scenery';
                }))return false;
            }
            if (t.action === 'landsetheight')return !park.getFlag('forbidLandscapeChanges') && es.length === 1;
            if (!engines.clearance.treeRemovalAllowed(g))return false;
            return es.some(function(e){
                return engines.growthMemory.matchesTreeStep(e, t);
            }) && es.every(function(e){
                return e.type === 'surface' || engines.clearance.clearableTree(e, g);
            });
        }
        function costOK(q, total){
            return engines.actionGateway.validResult(q) && (park.getFlag('noMoney') || (typeof q.cost === 'number' && isFinite(q.cost) && total <= plan.budget && park.cash - total >= engines.reserves.cashReserve()));
        }
        function step(){
            if (!alive()){
                end('Preparation stopped; completed changes retained', false);
                return;
            }
            if (index === plan.steps.length){
                if (plan.landing)state.landing = plan.landing;
                end('Done: ' + plan.label, true);
                return;
            }
            var t = plan.steps[index];
            if (!safe(t)){
                end('Preparation site changed ' + engines.coordinates.key(t.p), false);
                return;
            }
            context.queryAction(t.action, t.args, function(q){
                try{
                    var cost = Math.max(0, q && q.cost || 0);
                    if (!alive() || !safe(t) || !costOK(q, spent + cost)){
                        end('Preparation rejected: ' + t.action + ' ' + engines.actionGateway.errorText(q), false);
                        return;
                    }
                    engines.roundMonitor.event(round, 'EXECUTE', t.action + ' at ' + engines.coordinates.key(t.p) + ' | ' + engines.roundMonitor.quoteText(q));
                    context.executeAction(t.action, t.args, function(r){
                        try{
                            if (generation !== state.generation)return;
                            if (!engines.actionGateway.validResult(r)){
                                end('Preparation execution rejected: ' + engines.actionGateway.errorText(r), false);
                                return;
                            }
                            var es = engines.mapSurvey.elements(t.p.x, t.p.y), g = engines.mapSurvey.surface(es), ok = t.action === 'landsetheight' ? g && g.baseZ === t.args.height * 8 && g.slope === 0:!es.some(function(e){
                                return e.type === 'small_scenery' && e.object === t.args.object && e.quadrant === t.args.quadrant && e.baseZ === t.args.z;
                            });
                            if (!ok){
                                end('Preparation verification failed ' + engines.coordinates.key(t.p), false);
                                return;
                            }
                            state.actions++;
                            spent += cost;
                            index++;
                            if (engines.runtimeJobs.slicedRuntime)engines.workScheduler.buildContinuation = step; else step();
                        }catch (e){
                            end('Preparation error: ' + String(e), false);
                        }
                    });
                }catch (e){
                    end('Preparation error: ' + String(e), false);
                }
            });
        }
        // Quote every independent tile before making changes; on tiles containing trees, native land quote may be rejected before clearance. In that case do not start.
        function preflight(i){
            if (!alive()){
                end('Preparation stopped', false);
                return;
            }
            if (i === plan.steps.length){
                step();
                return;
            }
            var t = plan.steps[i];
            context.queryAction(t.action, t.args, function(q){
                try{
                    var cost = Math.max(0, q && q.cost || 0);
                    quoted += cost;
                    if (!alive() || !costOK(q, quoted)){
                        end('Preparation preflight rejected: ' + t.action + ' ' + engines.actionGateway.errorText(q), false);
                        return;
                    }
                    if (engines.runtimeJobs.slicedRuntime)engines.workScheduler.buildContinuation = function(){
                        preflight(i + 1);
                    }; else preflight(i + 1);
                }catch (e){
                    end('Preparation error: ' + String(e), false);
                }
            });
        }
        try{
            preflight(0);
        }catch (e){
            end('Preparation error: ' + String(e), false);
        }
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        runPreparation: runPreparation
    });
}
