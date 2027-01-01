/*
 * Autonomous Park AI v0.22.0 – terrain/landPurchaseExecutor
 * Owns land purchase executor responsibilities.
 * Explicit dependencies: actionGateway, config, coordinates, corridorState, districtAcquisition, landGeometry, landNecessity, landPurchasePlanner, lifecycle, loanRepayment, mapSurvey, moduleSettings, parkState, parkStorage, reserves, rightsPolicy, roundMonitor, runtimeJobs, workScheduler, zoneSurvey
 * Private variables and functions remain in this motor closure.
 */
function createLandPurchaseExecutorMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function runLandPurchase(plan){
        if(!plan.project&&(!engines.districtAcquisition.approved(plan,engines.parkAnalysis.analyse())||!engines.districtAcquisition.validate(plan,true))){
            engines.landSearchState.resetSearch();
            engines.roundMonitor.log('Land not purchased: no reserved attraction');
            engines.lifecycle.finish();return;
        }
        var heightIssue=engines.buildVolume.projectSupportIssue(plan.project);
        if(heightIssue){
            engines.roundMonitor.event(engines.roundMonitor.latestRound(),'HEIGHT PREFLIGHT',heightIssue+' | no land purchase');
            state.decision='Height preflight: '+heightIssue;
            engines.roundMonitor.log(state.decision+' | no land purchase');
            engines.networkExpansion.consumePurchase(plan);
            engines.landSearchState.resetSearch();
            engines.lifecycle.finish();return;
        }
        engines.networkExpansion.consumePurchase(plan);
        engines.corridorState.resetCorridor();
        engines.mapSurvey.tileCache=null;
        var round = engines.roundMonitor.latestRound(), epoch = state.epoch, generation = state.generation, index = 0, spent = 0, quotes = [], ended = false, purchased = 0;
        state.busy = true;
        engines.roundMonitor.outcome(round, 'Buying park land');
        engines.roundMonitor.event(round, 'PLAN', plan.label);
        function alive(){
            return epoch === state.epoch && generation === state.generation && state.running && engines.lifecycle.supported() && !context.paused && engines.moduleSettings.autoBuild() && state.landExpansion;
        }
        function end(ok, msg){
            if (ended || generation !== state.generation)return;
            ended = true;
            state.landRetryUntil = date.ticksElapsed + (ok ? 80:Math.min(2400,160 + plan.steps.length*16));
            if (purchased){
                state.lastLandMonth = date.monthsElapsed;
                if (!ok)state.alternativeChecks = {};
                state.spaceMisses = 0;
                engines.zoneSurvey.globalZones = {};
            }
            if(ok&&plan.strategicAccess)engines.districtAcquisition.queueAccess(plan.strategicAccess);
            if (!ok && plan.project&&purchased&&engines.expansionProject.valid(plan.project)){
                var keep=plan.project,remaining=Object.assign({},plan,{steps:plan.steps.slice(index)});delete remaining.project;
                keep.landPlan=remaining;keep.committed=true;keep.phase='land waiting';state.expansionProject=keep;
                engines.expansionProject.report('paused',keep.item.kind.name+' | partial land purchase retained | '+msg);
            }
            if (ok && plan.project){
                state.expansionProject = plan.project;
                state.expansionProject.committed=true;
                delete state.expansionProject.landPlan;
                state.expansionProject.phase=plan.project.accessPlan?'access':'ride';
                state.expansionProject.route=state.expansionProject.route||[];
                state.landing = {p:plan.project.site.anchor, until:state.cycles + 5};
            }
            engines.districtAcquisition.report(ok?'purchased':'interrupted',msg+' | '+purchased+'/'+plan.steps.length+' acquired | '+engines.config.money(spent));
            state.decision = msg;
            engines.roundMonitor.event(round, ok ? 'LAND VERIFIED':'LAND STOPPED', msg + ' | ' + purchased + '/' + plan.steps.length + ' acquired | ' + engines.config.money(spent));
            engines.roundMonitor.outcome(round, ok ? 'Completed':'Land purchase interrupted');
            engines.lifecycle.finish();
            engines.roundMonitor.log(msg);
        }
        function eligible(t){
            return engines.mapSurvey.inside(t.p.x, t.p.y) && engines.rightsPolicy.offered(engines.mapSurvey.surface(engines.mapSurvey.rawElements(t.p.x, t.p.y)),t.setting);
        }
        function quotedCost(q){
            return engines.actionGateway.validResult(q) && (park.getFlag('noMoney') || Number.isSafeInteger(q.cost) && q.cost >= 0) ? (park.getFlag('noMoney') ? 0:q.cost):null;
        }
        function permitted(total, remaining){
            var f = engines.loanRepayment.financeSnapshot();
            return alive() && (f.noMoney || total <= plan.landLimit && total + plan.buildCost <= plan.budget && f.cash - remaining - plan.buildCost >= engines.reserves.financeReserve(f));
        }
        function later(fn){
            if (engines.runtimeJobs.slicedRuntime)engines.workScheduler.buildContinuation = fn; else fn();
        }
        function advanceQuote(i){
            if (!alive()){
                end(false, 'Land purchase stopped before execution');
                return;
            }
            if (i === plan.steps.length){
                var issue=engines.buildVolume.projectSupportIssue(plan.project);
                if(issue){end(false,'Height preflight changed during land quotes: '+issue);return;}
                if (!permitted(quotes.reduce(function(a, b){
                    return a + b;
                }, 0), quotes.reduce(function(a, b){
                    return a + b;
                }, 0))){
                    end(false, 'Land and ride budget no longer affordable');
                    return;
                }
                if(plan.ownedSpaceRoots&&!(plan.project&&plan.project.committed)&&plan.steps.length&&engines.landNecessity.heldFor(plan,plan.ownedSpaceRoots,plan.budget,engines.parkAnalysis.analyse())){end(false,'Land purchase stopped: owned build volume still available; use current park first');return;}
                if((plan.backgroundLand||plan.preview&&plan.project&&plan.project.item)&&engines.landPurchasePlanner.validateCandidate(plan,engines.parkAnalysis.analyse(),plan.budget)!=='ok'){end(false,'Land project changed during native quotes');return;}
                if(plan.strategicAccess&&!engines.districtAcquisition.validate(plan,true)){end(false,'District route or purchased footprint changed during quotes');return;}
                step();
                return;
            }
            var t = plan.steps[i];
            if (!eligible(t)){
                end(false, 'Land no longer for sale ' + engines.coordinates.key(t.p));
                return;
            }
            try{
                context.queryAction('landbuyrights', engines.landGeometry.landStepArgs(t), function(q){
                    try{
                        if (!alive() || !eligible(t)){
                            end(false, 'Land sale or park changed');
                            return;
                        }
                        var c = quotedCost(q);
                        if (c === null){
                            end(false, 'Land preflight rejected ' + engines.coordinates.key(t.p) + ': ' + engines.actionGateway.errorText(q));
                            return;
                        }
                        quotes[i] = c;
                        var total = quotes.reduce(function(a, b){
                            return a + b;
                        }, 0);
                        if (!permitted(total, total)){
                            end(false, 'Native land quote exceeds cash budget');
                            return;
                        }
                        later(function(){
                            advanceQuote(i + 1);
                        });
                    }catch (e){
                        end(false, 'Land quote error: ' + String(e));
                    }
                });
            }catch (e){
                end(false, 'Land action unavailable: ' + String(e));
            }
        }
        function step(){
            if (!alive()){
                end(false, 'Land purchase stopped; completed purchases retained');
                return;
            }
            if (index === plan.steps.length){
                end(true, 'Done: ' + plan.label);
                return;
            }
            var t = plan.steps[index], args = engines.landGeometry.landStepArgs(t);
            if (!eligible(t)){
                end(false, 'Land sale changed ' + engines.coordinates.key(t.p));
                return;
            }
            try{
                context.queryAction('landbuyrights', args, function(q){
                    try{
                        var cost = quotedCost(q), remaining = cost === null ? Infinity:cost + quotes.slice(index + 1).reduce(function(a, b){
                            return a + b;
                        }, 0);
                        if (cost === null || !eligible(t) || !permitted(spent + remaining, remaining)){
                            end(false, 'Land quote rejected or budget changed ' + engines.coordinates.key(t.p));
                            return;
                        }
                        engines.roundMonitor.event(round, 'LAND EXECUTE', (t.setting === 0 ? 'Land ':'Rights ') + engines.coordinates.key(t.p) + ' | ' + engines.config.money(cost));
                        context.executeAction('landbuyrights', args, function(r){
                            try{
                                if (generation !== state.generation)return;
                                if (!engines.actionGateway.validResult(r)){
                                    end(false, 'Land execution rejected ' + engines.coordinates.key(t.p) + ': ' + engines.actionGateway.errorText(r));
                                    return;
                                }
                                var g = engines.mapSurvey.surface(engines.mapSurvey.rawElements(t.p.x, t.p.y)), ok = g && (t.setting === 0 ? g.hasOwnership:g.hasConstructionRights);
                                if (!ok){
                                    end(false, 'Native land ownership not verified ' + engines.coordinates.key(t.p));
                                    return;
                                }
                                engines.acquisitionAvailability.purchaseObserved(t.p);
                                purchased++;
                                spent += !park.getFlag('noMoney') && Number.isSafeInteger(r.cost) && r.cost >= 0 ? r.cost:cost;
                                index++;
                                state.actions++;
                                state.lastLandMonth = date.monthsElapsed;
                                if(plan.project&&engines.expansionProject.valid(plan.project)){
                                    var ep=plan.project,remaining=Object.assign({},plan,{steps:plan.steps.slice(index)});delete remaining.project;
                                    ep.landPlan=remaining;ep.committed=true;ep.phase='land';state.expansionProject=ep;
                                }
                                if (purchased === 1)engines.parkStorage.persistPark();
                                later(step);
                            }catch (e){
                                end(false, 'Land verification error: ' + String(e));
                            }
                        });
                    }catch (e){
                        end(false, 'Land execution error: ' + String(e));
                    }
                });
            }catch (e){
                end(false, 'Land query unavailable: ' + String(e));
            }
        }
        advanceQuote(0);
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        runLandPurchase: runLandPurchase
    });
}
