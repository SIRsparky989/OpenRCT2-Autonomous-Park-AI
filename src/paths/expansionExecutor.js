/*
 * Autonomous Park AI v0.22.0 – paths/expansionExecutor
 * Owns expansion executor responsibilities.
 * Explicit dependencies: actionGateway, assetOwnership, coordinates, corridorState, districtAcquisition, entranceSeed, expansionGeometry, growthMemory, lifecycle, mapSurvey, moduleSettings, networkExpansion, parkAnalysis, parkState, pathGeometry, portalTerrain, reserves, roundMonitor, runtimeJobs, scenario, trackTerrain, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createExpansionExecutorMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function runExpansion(plan){
        if(!plan.seedGate&&!plan.project&&(!engines.districtAcquisition.approved(plan,engines.parkAnalysis.analyse())||!engines.districtAcquisition.validate(plan,false))){
            engines.roundMonitor.log('Access not executed: no reserved attraction');
            if(plan.landDistrict)engines.districtAcquisition.claim(plan);
            engines.lifecycle.finish();return;
        }
        var heightIssue=engines.buildVolume.projectSupportIssue(plan.project);
        if(heightIssue){
            engines.roundMonitor.event(engines.roundMonitor.latestRound(),'HEIGHT PREFLIGHT',heightIssue+' | access not started');
            state.decision='Height preflight: '+heightIssue;
            engines.roundMonitor.log(state.decision+' | access not started');
            if(plan.networkExpansion)engines.networkExpansion.claim(plan);
            if(plan.landCorridor&&state.expansionProject===plan.expansionProject)engines.expansionProject.release(state.expansionProject,heightIssue);
            engines.lifecycle.finish();return;
        }
        if(plan.networkExpansion && !engines.networkExpansion.claim(plan)){
            engines.roundMonitor.log('Access not executed: reserved attraction project changed');
            engines.lifecycle.finish();return;
        }
        engines.corridorState.resetCorridor();
        if(plan.project){
            if(!Number.isFinite(plan.rideReserve)){
                var ep=plan.project,site=ep.site;
                plan.rideReserve=Math.ceil(1.15*(engines.constructionCosts.estimate(ep.item.kind,ep.item.design,site,ep.z)+(site.paths||[]).length*120+(site.portals||(site.en?[site]:[])).length*400));
                plan.budget=Math.max(0,plan.budget-plan.rideReserve);
            }
            engines.expansionProject.begin(plan);
        }
        var round = engines.roundMonitor.latestRound(), epoch = state.epoch, generation = state.generation, index = 0, spent = 0, route = plan.route, ended = false, created = [], portal = null, ending = false;
        engines.mapSurvey.tileCache = null;
        // planning is complete; never reuse map wrappers across native actions
        state.busy = true;
        engines.roundMonitor.outcome(round, 'Expanding');
        engines.roundMonitor.event(round, 'PLAN', plan.label + ' | ' + route.length + ' tiles');
        function alive(){
            return !ended && epoch === state.epoch && generation === state.generation && state.running && engines.lifecycle.supported() && !context.paused && !state.dry && engines.moduleSettings.autoBuild() && (!plan.landDistrict || state.landExpansion);
        }
        function rememberTip(){
            if (!index || plan.seedGate)return;
            var tip = route[index - 1];
            state.growthTip = {p:{x:tip.p.x, y:tip.p.y, z:tip.z}, until:state.cycles + 60};
            if (tip.sd === null)state.anchorCache[engines.coordinates.key(tip.p) + ':' + tip.z] = state.growthTip.p;
        }
        function end(msg, success, rejected){
            if (ended || ending || generation !== state.generation)return;
            if (portal && !success && !engines.pathGeometry.pathElement(portal.p, portal.pathZ)){
                ending = true;
                restorePortal(portal, function(ok){
                    ending = false;
                    portal = null;
                    if (!ok)msg += ' | portal terrain not restored';
                    end(msg, success, rejected);
                });
                return;
            }
            ended = true;
            if(plan.project)engines.expansionProject.end(plan,index,success,rejected,msg);
            if(plan.landDistrict&&plan.strategicInvestment){engines.districtAcquisition.report(success?'district connected':'district access interrupted',msg);if(success)engines.districtAcquisition.claim(plan);else engines.districtAcquisition.interrupted(plan,index,msg,rejected);}
            state.decision = msg;
            engines.roundMonitor.event(round, success ? 'OK':'FAILED', msg);
            if (!success){
                if (rejected && route[index])engines.growthMemory.rememberGrowthFailure(route[index], msg);
                state.expansionBlocked[plan.key] = state.cycles + (plan.strategic && rejected ? 2:8);
                if (round && rejected)round.failureSummary = ['Expansion: ' + msg, 'Route: ' + plan.label, 'Verified path tiles: ' + index + '/' + route.length, 'Rejected geometry temporarily excluded; connected prefix kept'];
                // Keep the verified, connected prefix available to the next search.
                // Only an actually constructed, unlinked segment is an orphan.
                created.slice(index).forEach(function(a){
                    if (a && !a.foundation)a.orphan = true;
                });
                rememberTip();
                if (index)engines.roundMonitor.event(round, 'PREFIX RETAINED', index + ' connected tiles; next search may continue at ' + engines.coordinates.key(route[index - 1].p) + ' Z ' + route[index - 1].z);
                engines.roundMonitor.outcome(round, 'Expansion deferred: ' + msg);
            }else{
                state.expansions++;
                state.growthTip = null;
                var tip = route[route.length - 1];
                state.landing = {p:{x:tip.p.x, y:tip.p.y, z:tip.z}, until:state.cycles + (plan.strategic ? 60:5)};
                if (plan.strategic){
                    state.districtsSinceBuild++;
                    state.areaPlan = {p:tip.p, z:tip.z, room:plan.areaRoom, month:date.monthsElapsed, builtCycle:state.cycles, until:engines.scenario.gameMonth() + 1, route:(plan.prefix||[]).concat(route),strategicInvestment:!!plan.strategicInvestment,plots:plan.plots,allowUnderground:plan.allowUnderground,intent:plan.intent,minimumRoom:plan.minimumRoom,rideReserve:plan.rideReserve};
                    if(plan.intent)engines.districtAcquisition.report('district reserved','Retained attraction intent type '+plan.intent.type+' / object '+plan.intent.object);
                }
                // Project owner and full verified route already updated by project motor.
                engines.roundMonitor.outcome(round, 'Completed');
            }
            engines.lifecycle.finish();
            engines.roundMonitor.log(msg);
        }
        function safeStep(t, allowPortal, allowTrees){
            var gate = index === 0 && plan.seedGate;
            var trees = allowTrees ? engines.growthMemory.pathTreeSteps(t):[];
            if (trees.length && (!t.trees || !trees.every(function(a){
                return t.trees.some(function(b){
                    return a.args.object === b.args.object && a.args.quadrant === b.args.quadrant && a.args.z === b.args.z;
                });
            })))return false;
            if (!engines.expansionGeometry.expansionPath(t.p, t.z, t.sd, t.prev, [], gate, allowPortal && !!t.terrain, trees))return false;
            var g = engines.mapSurvey.surface(engines.mapSurvey.elements(t.p.x, t.p.y));
            if (!engines.portalTerrain.pathSurfaceFits(g, t.z, t.sd) && (!allowPortal || !engines.portalTerrain.samePortal(t.terrain, engines.portalTerrain.portalTerrainPlan(t.p, t.z, t.sd, engines.mapSurvey.elements(t.p.x, t.p.y)))))return false;
            var from = engines.expansionGeometry.expansionLive(t.prev), to = engines.expansionGeometry.expansionLive(t.p);
            if (!engines.expansionGeometry.expansionSeamClear(t, from, to))return false;
            return gate ? engines.entranceSeed.sameGate(gate) && engines.coordinates.same(t.prev, gate.p) && t.d === gate.d && t.inZ === gate.z:!!engines.expansionGeometry.expansionSource(t, from);
        }
        function reserve(){
            return plan.seedGate || plan.strategic || plan.networkExpansion ? engines.reserves.financeReserve(engines.parkAnalysis.analyse()):engines.reserves.cashReserve();
        }
        function payable(q, extra){
            return engines.actionGateway.validResult(q) && (park.getFlag('noMoney') || typeof q.cost === 'number' && isFinite(q.cost) && spent + Math.max(0, q.cost) + extra <= plan.budget && park.cash - Math.max(0, q.cost) - extra >= reserve() + (plan.rideReserve||0));
        }
        function restorePortal(a, done){
            if (generation !== state.generation || context.paused || !engines.lifecycle.supported() || !engines.portalTerrain.portalLandSafe(a.p) || !engines.portalTerrain.portalLandMatches(a.p, a.z, a.slope)){
                done(false);
                return;
            }
            var args = engines.portalTerrain.portalLandArgs(a.p, a.oldZ, a.oldSlope);
            engines.roundMonitor.event(round, 'PORTAL ROLLBACK', 'Restore ' + engines.coordinates.key(a.p) + ' Z ' + a.oldZ + ' slope ' + a.oldSlope);
            try{
                context.queryAction('landsetheight', args, function(q){
                    if (generation !== state.generation)return;
                    if (!payable(q, 0) || !engines.portalTerrain.portalLandSafe(a.p) || !engines.portalTerrain.portalLandMatches(a.p, a.z, a.slope)){
                        done(false);
                        return;
                    }
                    try{
                        context.executeAction('landsetheight', args, function(r){
                            if (generation !== state.generation)return;
                            var ok = engines.actionGateway.validResult(r) && engines.portalTerrain.portalLandMatches(a.p, a.oldZ, a.oldSlope);
                            if (ok){
                                state.actions++;
                                spent += Math.max(0, q.cost || 0);
                                engines.roundMonitor.event(round, 'PORTAL RESTORED', engines.coordinates.key(a.p));
                            }
                            done(ok);
                        });
                    }catch (e){
                        done(false);
                    }
                });
            }catch (e){
                done(false);
            }
        }
        function preparePortal(t, where, retry){
            var edit = engines.portalTerrain.portalTerrainPlan(t.p, t.z, t.sd, engines.mapSurvey.elements(t.p.x, t.p.y));
            if (!engines.portalTerrain.samePortal(t.terrain, edit) || !alive() || !safeStep(t, true)){
                end('Portal site changed ' + where, false, true);
                return;
            }
            var args = engines.portalTerrain.portalLandArgs(t.p, edit.z, edit.slope);
            engines.roundMonitor.event(round, 'PORTAL QUERY', where + ' | land ' + edit.oldZ + '/' + edit.oldSlope + ' -> ' + edit.z + '/' + edit.slope);
            try{
                context.queryAction('landsetheight', args, function(q){
                    try{
                        if (!alive()){
                            end('Stopped before terrain work', false, false);
                            return;
                        }
                        if (!engines.portalTerrain.samePortal(edit, engines.portalTerrain.portalTerrainPlan(t.p, t.z, t.sd, engines.mapSurvey.elements(t.p.x, t.p.y))) || !safeStep(t, true)){
                            end('Portal site changed ' + where, false, true);
                            return;
                        }
                        // Leave room for the reverse edit and the subsequent path.
                        if (!payable(q, Math.max(0, q.cost || 0) + 500)){
                            end('Portal land quote ' + where + ': ' + (engines.actionGateway.validResult(q) ? 'budget reserve':engines.actionGateway.errorText(q)), false, !engines.actionGateway.validResult(q));
                            return;
                        }
                        engines.roundMonitor.event(round, 'PORTAL EXECUTE', where + ' | ' + engines.roundMonitor.quoteText(q));
                        context.executeAction('landsetheight', args, function(r){
                            try{
                                if (generation !== state.generation || ended)return;
                                if (!engines.actionGateway.validResult(r)){
                                    end('Portal land execution ' + where + ': ' + engines.actionGateway.errorText(r), false, true);
                                    return;
                                }
                                if (engines.portalTerrain.portalLandMatches(t.p, edit.z, edit.slope)){
                                    portal = Object.assign({}, edit, {pathZ:t.z});
                                    state.actions++;
                                    spent += Math.max(0, q.cost || 0);
                                }
                                if (!portal || !safeStep(t, false)){
                                    end('Portal verification ' + where, false, true);
                                    return;
                                }
                                engines.roundMonitor.event(round, 'PORTAL VERIFIED', engines.coordinates.key(t.p) + ' | Z ' + edit.z + ' slope ' + edit.slope + '; retry same path');
                                if (!alive()){
                                    end('Stopped after portal preparation', false, false);
                                    return;
                                }
                                if (engines.runtimeJobs.slicedRuntime)engines.workScheduler.buildContinuation = retry; else retry();
                            }catch (e){
                                end('Portal error ' + where + ': ' + String(e), false, true);
                            }
                        });
                    }catch (e){
                        end('Portal query ' + where + ': ' + String(e), false, true);
                    }
                });
            }catch (e){
                end('Portal query ' + where + ': ' + String(e), false, true);
            }
        }
        function step(){
            if (!alive()){
                end('Stopped; connected prefix kept', false, false);
                return;
            }
            if (index === route.length){
                end('Done: ' + plan.label, true, false);
                return;
            }
            var t = route[index], args = engines.expansionGeometry.expansionArgs(t, plan.materials), where = engines.coordinates.key(t.p) + ' Z ' + t.z + ' slope ' + (t.sd === null ? 'flat':t.sd);
            if (!safeStep(t, true, true)){
                end('Site changed ' + where, false, true);
                return;
            }
            function clearTrees(){
                if (!alive() || !safeStep(t, true, true)){
                    end('Tree clearance site changed ' + where, false, true);
                    return;
                }
                var trees = engines.growthMemory.pathTreeSteps(t);
                if (!trees.length){
                    if (!safeStep(t, true)){
                        end('Path still blocked ' + where, false, true);
                        return;
                    }
                    queryPath(false);
                    return;
                }
                var a = trees[0];
                engines.roundMonitor.event(round, 'TREE QUERY', where);
                try{
                    context.queryAction(a.action, a.args, function(q){
                        try{
                            if (!alive() || !safeStep(t, true, true) || !engines.growthMemory.pathTreeSteps(t).some(function(b){
                                return b.args.z === a.args.z && b.args.object === a.args.object && b.args.quadrant === a.args.quadrant;
                            })){
                                end('Tree changed ' + where, false, true);
                                return;
                            }
                            if (!payable(q, 500)){
                                end('Tree clearance quote ' + where + ': ' + (engines.actionGateway.validResult(q) ? 'budget reserve':engines.actionGateway.errorText(q)), false, !engines.actionGateway.validResult(q));
                                return;
                            }
                            context.executeAction(a.action, a.args, function(r){
                                try{
                                    if (generation !== state.generation || ended)return;
                                    if (!engines.actionGateway.validResult(r) || engines.expansionGeometry.expansionLive(t.p).some(function(e){
                                        return engines.growthMemory.matchesTreeStep(e, a);
                                    })){
                                        end('Tree clearance failed ' + where + ': ' + engines.actionGateway.errorText(r), false, true);
                                        return;
                                    }
                                    state.actions++;
                                    spent += Math.max(0, q.cost || 0);
                                    engines.roundMonitor.event(round, 'TREE VERIFIED', where);
                                    if (engines.runtimeJobs.slicedRuntime)engines.workScheduler.buildContinuation = clearTrees; else clearTrees();
                                }catch (e){
                                    end('Tree clearance error ' + where + ': ' + String(e), false, true);
                                }
                            });
                        }catch (e){
                            end('Tree quote error ' + where + ': ' + String(e), false, true);
                        }
                    });
                }catch (e){
                    end('Tree query error ' + where + ': ' + String(e), false, true);
                }
            }
            function queryPath(prepared){
                if (!alive()){
                    end('Stopped before path placement', false, false);
                    return;
                }
                engines.roundMonitor.event(round, 'QUERY', 'footpathplace ' + where);
                // Query on the LIVE prefix: a later ramp must not be rejected just
                // because the previous ramp has not been installed yet.
                context.queryAction('footpathplace', args, function(q){
                    try{
                        if (!alive()){
                            end('Stopped before path placement', false, false);
                            return;
                        }
                        if (!engines.actionGateway.validResult(q)){
                            if (!prepared && t.terrain && engines.trackTerrain.trackLandError(q)){
                                preparePortal(t, where, function(){
                                    queryPath(true);
                                });
                                return;
                            }
                            // Prefer native automatic clearance; explicit removal is only a fallback after a collision.
                            if (/obstruct|collision|in the way|intersect|tree|in de weg|bezet|bots|boom/i.test(engines.actionGateway.errorText(q)) && engines.growthMemory.pathTreeSteps(t).length){
                                clearTrees();
                                return;
                            }
                            end('Query ' + where + ': ' + engines.actionGateway.errorText(q), false, true);
                            return;
                        }
                        if (!safeStep(t, !prepared)){
                            end('Site changed ' + where, false, true);
                            return;
                        }
                        var cost = Math.max(0, q.cost || 0);
                        engines.expansionProject.observe(t,cost);
                        if (!park.getFlag('noMoney') && (typeof q.cost !== 'number' || !isFinite(q.cost) || spent + cost > plan.budget || park.cash - cost < (plan.seedGate || plan.strategic || plan.networkExpansion ? engines.reserves.financeReserve(engines.parkAnalysis.analyse()):engines.reserves.cashReserve()) + (plan.rideReserve||0))){
                            end('Budget reserve at ' + where, false, false);
                            return;
                        }
                        engines.roundMonitor.event(round, 'EXECUTE', 'footpathplace ' + where + ' | ' + engines.roundMonitor.quoteText(q));
                        context.executeAction('footpathplace', args, function(r){
                            try{
                                if (generation !== state.generation || ended)return;
                                if (!engines.actionGateway.validResult(r)){
                                    end('Execute ' + where + ': ' + engines.actionGateway.errorText(r), false, true);
                                    return;
                                }
                                state.actions++;
                                state.built++;
                                spent += cost;
                                var firstGate = index === 0 && plan.seedGate, link = engines.expansionGeometry.expansionLinkState(t, firstGate), record = null;
                                // Store only the newly placed native path, not an arbitrary
                                // same-height element. A query-success alone is not proof of a link.
                                if (link.piece){
                                    engines.assetOwnership.recordPath(t.p, t.z, - 1, link.piece);
                                    record = state.ownedPaths[engines.coordinates.key(t.p) + ':' + t.z];
                                    record.expires = date.ticksElapsed + 32000;
                                    created.push(record);
                                }
                                function verified(info){
                                    if (record && plan.seedGate){
                                        record.foundation = true;
                                        delete record.expires;
                                    }
                                    if (record && plan.strategic)record.district = true;
                                    if (t.sd === null && engines.mapSurvey.flatPath(engines.expansionGeometry.expansionLive(t.p), true, t.z))state.anchorCache[engines.coordinates.key(t.p) + ':' + t.z] = {x:t.p.x, y:t.p.y, z:t.z};
                                    portal = null;
                                    index++;
                                    engines.expansionProject.checkpoint(plan,index);
                                    if(plan.landDistrict&&plan.strategicInvestment&&index<route.length)engines.districtAcquisition.checkpoint(plan,index);
                                    engines.roundMonitor.event(round, 'VERIFIED', where + ' | ' + index + '/' + route.length);
                                    if (!alive()){
                                        end('Stopped; connected prefix kept', false, false);
                                        return;
                                    }
                                    if (engines.runtimeJobs.slicedRuntime)engines.workScheduler.buildContinuation = step; else step();
                                }
                                function mismatch(info, why){
                                    engines.roundMonitor.event(round, 'EDGE DETAIL', info.detail + (why ? ' | ' + why:''));
                                    if (record)record.orphan = true;
                                    end('Edge mismatch ' + where + ' | ' + info.detail + (why ? ' | ' + why:''), false, true);
                                }
                                // If the geometry is right but the edge bits are missing, try
                                // exactly once to reconnect the newly built piece using the
                                // native same-material FootpathPlaceAction update. No direct
                                // edge writes, no altering the preceding path's material.
                                function canReconnect(info){
                                    var e = info.piece, es = engines.expansionGeometry.expansionLive(t.p);
                                    return alive() && record && info.shape && info.source && info.seam && e &&
                                    // Native sloped-path updates also clear walls on the
                                    // outward edge. Don't touch newly added scenery.
                                    (t.sd === null || !engines.expansionGeometry.expansionWall(es, t.sd, t.z, t.z + 48) && !engines.expansionGeometry.expansionWall(es, engines.coordinates.rev(t.sd), t.z, t.z + 48)) &&
                                    es.filter(function(q){
                                        return q.type === 'footpath' && q.baseZ === t.z;
                                    }).length === 1 &&
                                    (plan.materials.flags === 2 ? e.object === plan.materials.object:e.surfaceObject === plan.materials.object && e.railingsObject === plan.materials.railings);
                                }
                                function reconnect(){
                                    if (generation !== state.generation || ended)return;
                                    var info = engines.expansionGeometry.expansionLinkState(t, firstGate);
                                    if (info.linked){
                                        verified(info);
                                        return;
                                    }
                                    if (!canReconnect(info)){
                                        mismatch(info, 'native reconnect unsafe or unavailable');
                                        return;
                                    }
                                    engines.roundMonitor.event(round, 'EDGE RETRY', info.detail);
                                    try{
                                        context.queryAction('footpathplace', args, function(rq){
                                            try{
                                                if (generation !== state.generation || ended)return;
                                                var now = engines.expansionGeometry.expansionLinkState(t, firstGate);
                                                if (now.linked){
                                                    verified(now);
                                                    return;
                                                }
                                                if (!canReconnect(now) || !payable(rq, 0)){
                                                    mismatch(now, engines.actionGateway.validResult(rq) ? 'reconnect stopped or budget reserve':engines.actionGateway.errorText(rq));
                                                    return;
                                                }
                                                context.executeAction('footpathplace', args, function(rr){
                                                    try{
                                                        if (generation !== state.generation || ended)return;
                                                        var finalLink = engines.expansionGeometry.expansionLinkState(t, firstGate);
                                                        if (!engines.actionGateway.validResult(rr)){
                                                            mismatch(finalLink, engines.actionGateway.errorText(rr));
                                                            return;
                                                        }
                                                        state.actions++;
                                                        spent += Math.max(0, rq.cost || 0);
                                                        if (!finalLink.linked){
                                                            mismatch(finalLink, 'native retry did not connect');
                                                            return;
                                                        }
                                                        engines.roundMonitor.event(round, 'EDGE RECONNECTED', finalLink.detail);
                                                        verified(finalLink);
                                                    }catch (e){
                                                        mismatch(engines.expansionGeometry.expansionLinkState(t, firstGate), String(e));
                                                    }
                                                });
                                            }catch (e){
                                                mismatch(engines.expansionGeometry.expansionLinkState(t, firstGate), String(e));
                                            }
                                        });
                                    }catch (e){
                                        mismatch(engines.expansionGeometry.expansionLinkState(t, firstGate), String(e));
                                    }
                                }
                                if (link.linked){
                                    verified(link);
                                    return;
                                }
                                if (!alive()){
                                    mismatch(link, 'stopped before reconnect');
                                    return;
                                }
                                if (engines.runtimeJobs.slicedRuntime)engines.workScheduler.buildContinuation = reconnect; else reconnect();
                            }catch (e){
                                end('Path verification ' + where + ': ' + String(e), false, true);
                            }
                        });
                    }catch (e){
                        end('Path query ' + where + ': ' + String(e), false, true);
                    }
                });
            }
            queryPath(false);
        }
        try{
            step();
        }catch (e){
            end('Expansion error: ' + String(e), false, false);
        }
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        runExpansion: runExpansion
    });
}
