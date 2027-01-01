/*
 * Autonomous Park AI v0.22.0 – core/decision
 * Select and prioritize plans from independent domain motors.
 * Explicit dependencies: adaptiveQueue, config, constructionPlanner, designCache, globalMemory, growthPolicy, incidentRecovery, inventory, landSearchState, liveRideObserver, loanRepayment, localTracks, maintenancePlanner, mapSurvey, marketing, moduleSettings, networkExpansion, parkControl, parkState, preventiveMaintenance, pricing, projectCredit, research, reserves, rideQuota, runtimeJobs, scenario, staffing, terrainRecovery, trackObserver, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createDecisionMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    // Decision Engine: compare scored candidates; explain funding, eligibility and final choice.
    function decide(s, manual, onPlan, handoff) {
        if(!engines.scenarioLearning.autonomous())return engines.scenarioLearning.manage(s,manual);
        var serviceRevision=engines.engineCoordinator.revision();
        if (!manual && !state.dry)engines.scenario.observeGrowth();
        state.trace = [(engines.localTracks.localTracks ? 'Local track library: ' + engines.localTracks.localTracks.designs.length + ' candidates; ' + engines.localTracks.localTracks.decoded + ' source designs analysed' + (engines.localTracks.localTracks.designs.length ? '':' (statistics only; local library not loaded)'):'Local track library not installed') + ' | ' + ['Mixed', 'Prebuilt', 'Adaptive', 'Procedural'][state.trackSource] + ' | ' + (state.legacyTracks ? 'track building enabled':'track building disabled')];
        var b = engines.reserves.projectBudget(s), p = engines.config.PROFILES[state.profile], credit = engines.projectCredit.loanPlanning(s, b);
        state.budgetNote = 'Project cap ' + (s.noMoney ? 'unlimited':engines.config.money(b)) + (credit.enabled ? ' | with credit ' + engines.config.money(credit.budget):' | reserve ' + engines.config.money(engines.reserves.financeReserve(s)));
        if (!s.noMoney)state.trace.push('Budget: ' + Math.round(engines.reserves.projectShare(s) * 100) + '% of cash after reserve & R&D');
        state.trace.push('Cash ' + engines.config.money(s.cash) + ' | loan ' + engines.config.money(s.loan) + ' | guests ' + s.guests + ' | rating ' + s.rating);
        state.trace.push('Borrowing: ' + (!engines.moduleSettings.autoLoans() || !state.borrowing ? 'disabled':s.noMoney ? 'no-money park':engines.config.money(credit.room) + ' available per project') + ' | candidate cap ' + (isFinite(credit.budget) ? engines.config.money(credit.budget):'unlimited'));
        if (state.lastBorrowMonth === s.month)state.trace.push('Repayment held: project borrowed this month');
        if (state.lastRepayMonth === s.month)state.trace.push('Borrowing held: repaid this month');
        if (state.failedBorrowMonth === s.month && date.ticksElapsed < state.failedBorrowUntil)state.trace.push('Borrowing held: failed financed project; retry in ' + (state.failedBorrowUntil - date.ticksElapsed) + ' ticks');
        if (state.moneyCheatPending)state.trace.push('Detected money cheat: full balance override when affordable');
        state.trace.push(engines.rideQuota.quotaText());
        state.trace.push(engines.growthPolicy.growthCadenceText());
        state.trace.push(engines.engineCoordinator.status());
        state.trace.push(engines.acquisitionAvailability.status());
        var landBackground=engines.landSearchState.status();if(landBackground)state.trace.push(landBackground);
        if (engines.designCache.designJob)state.trace.push('Design search queue: '+engines.designCache.queueStatus()+' | '+engines.designCache.designJob.job.progress());
        if (state.storageError)state.trace.push('WARNING: park storage unavailable; persistence not guaranteed');
        state.trace.push('Style ' + p.name + ' | R&D target ' + engines.research.FUND_NAMES[engines.research.fundingChoice(s)] + ' | adaptive budget');
        state.trace.push('Mobile search: ' + engines.workScheduler.perf.slices + ' slices | last ' + engines.workScheduler.perf.last + ' ms | peak ' + engines.workScheduler.perf.peak + ' ms | >8 ms ' + engines.workScheduler.perf.over);
        state.trace.push(engines.moduleSettings.modulesText());
        if(state.running&&engines.scenarioLearning.learningPolicy()!==0)state.trace.push(engines.scenarioLearning.summary());
        if(state.globalLearning)state.trace.push(engines.globalMemory.summary());
        var terrainStatus=engines.terrainRecovery.summary();if(terrainStatus)state.trace.push(terrainStatus);
        if(state.observeTracks){state.trace.push(engines.trackObserver.summary());if(state.globalLearning)state.trace.push(engines.liveRideObserver.summary());}
        var candidates = [], st = engines.staffing.staffingPlan(s), fin = engines.moduleSettings.autoLoans() && state.finance ? engines.loanRepayment.financePlan(s):null, rnd = engines.research.researchPlan(s), op = engines.parkControl.parkPlan(s), risk = engines.scenario.ratingRisk(), ad = engines.marketing.marketingPlan(s);
        state.trace.push('Marketing: ' + (!state.marketing ? 'disabled':s.noMoney ? 'no-money park':park.getFlag('forbidMarketingCampaigns') ? 'forbidden by scenario':ad ? ad.label:'no eligible campaign (demand, active campaigns, reserve or rating)'));
        state.trace.push('Staff: ' + (!state.autonomous || !state.staffing ? 'disabled':st ? st.label:'no eligible hire (target, park or reserve)'));
        state.trace.push('Loan: ' + (!engines.moduleSettings.autoLoans() || !state.finance ? 'disabled':fin ? fin.label:'no eligible repayment (loan, month or reserve)'));
        state.trace.push('Park control: ' + (!state.autonomous || !state.parkControl ? 'disabled':op ? op.label:'no opening/closing condition met'));
        state.trace.push('R&D action: ' + (!state.autonomous || !state.research ? 'disabled':rnd ? rnd.label:'no funding/priority change needed or API unavailable'));
        if(!manual&&!state.dry){
            var incident=engines.incidentRecovery.plan();if(incident)return incident;
            var inspection=engines.preventiveMaintenance.plan();if(inspection)candidates.push(inspection);
            var queue=engines.adaptiveQueue.plan();if(queue)candidates.push(queue);
        }
        var care = engines.maintenancePlanner.maintenancePlan(s, manual);
        if (care && care.score >= 240){
            state.trace.unshift('PRIORITY RECOVERY / TEST: ' + care.label + ' | ' + care.reason);
            return care;
        }
        if (care)candidates.push(care);
        if (risk === 2 && st){
            st.score = 310;
            state.trace.unshift('PRIORITY RATING PROTECTION: ' + st.label);
            return st;
        }
        if (risk === 2){
            var relief = engines.pricing.pricePlan(s);
            if (relief){
                state.trace.unshift('PRIORITY RATING: ' + relief.label);
                return relief;
            }
        }
        if (fin){
            state.trace.unshift('PRIORITY FINANCE: ' + fin.label);
            fin.score = 280;
            return fin;
        }
        if(rnd&&rnd.basicResearch){
            state.trace.unshift('PRIORITY BASIC FACILITY RESEARCH: '+rnd.label);
            return rnd;
        }
        if (op && onPlan && !manual && engines.runtimeJobs.slicedRuntime && state.running){
            state.trace.unshift('PRIORITY PARK CONTROL: ' + op.label);
            return op;
        }
        if (!engines.moduleSettings.autoBuild())state.trace.push('General construction: disabled');
        if (manual || !engines.moduleSettings.autoBuild() && !state.atm){
            var pr = engines.pricing.pricePlan(s);
            if (pr)return pr;
        }
        if (ad && ad.score >= 270){
            state.trace.unshift('PRIORITY GUEST OBJECTIVE: ' + ad.label + ' | ' + ad.reason);
            return ad;
        }
        if (ad)candidates.push(ad);
        if (st){
            st.score = state.profile === 2 ? 260:120;
            candidates.push(st);
        }
        if (rnd){
            candidates.push(rnd);
        }
        if (op){
            if (state.profile === 2)op.score = 270;
            candidates.push(op);
        }
        function finishDecision(build){
            if(!manual&&!state.dry)engines.engineCoordinator.publishBuild(build);
            // Infrastructure must have a concrete destination. Foundation seed is
            // the sole standalone growth exception; maintenance is separate.
            if(build&&(build.expansion&&!build.seedGate&&!build.project||build.landPurchase&&build.strategicAccess&&!build.project)&&!engines.districtAcquisition.approved(build,s)){
                state.trace.unshift('No standalone district access: no reserved attraction');
                build=null;
            }
            if (build && onPlan && !manual && engines.runtimeJobs.slicedRuntime && state.running && engines.inventory.catalogState && !engines.inventory.catalogState.ready && (build.construction || build.preparation || build.expansion)){
                // Never spend a full foundation search just to pick non-urgent R&D or staffing.
                build.score = Math.max(275, build.score);
                state.trace.unshift('Foundation priority: first attraction and essential facilities');
            }
            // A small or behind-target park must actually grow. Still allow urgent
            // recovery, rating protection, native finance and marketing to run first,
            // and leave periodic turns for staffing/research in a growing park.
            if (build && state.profile === 2 && engines.scenario.scenarioGrowthNeeded(s) && (build.construction || build.expansion) && (state.cycles % 3 !== 0 || !st && !rnd)){
                build.score = Math.max(268, build.score);
                state.trace.unshift('Scenario growth priority: feasible new capacity / access');
            }
            if(build&&engines.scenario.scenarioStrategy(s).investmentUrgent&&(build.construction||build.expansion||build.landPurchase)){
                build.score=Math.max(269,build.score);
                state.trace.unshift('Scenario objective investment priority: '+build.label);
            }
            if (engines.growthPolicy.rideGrowthPriority(build)){
                build.score = Math.max(269, build.score);
                state.trace.unshift('Growth cadence priority: execute a feasible attraction rather than defer to routine management');
            }
            if(build&&(build.networkExpansion||build.backgroundLand||build.landDistrict||build.landCorridor||build.construction&&build.expansionProject)){
                // An already validated, connected project is actionable growth,
                // not an optional speculative search. Routine R&D/staffing cannot
                // repeatedly outscore it; urgent recovery/finance/guest guards above remain.
                build.score=Math.max(269,build.score);
                build.priority=Math.max(7,build.priority||0);
                state.trace.unshift('Connected project priority: '+build.label);
            }
            if (build && build.construction && build.priority >= 7){
                build.score = Math.max(285,build.score);
                state.trace.unshift('PRIORITY GUEST NEED: '+build.label);
            }
            if (build){
                var advice = engines.rideQuota.constructionAdvice(s,build);
                state.trace.unshift(advice.reason);
                if (advice.recommend){build.score += advice.scoreDelta;candidates.push(build);}
            }
            if (!candidates.length){
                var pr = engines.pricing.pricePlan(s);
                if (pr)candidates.push(pr);
            }
            candidates.sort(function(a, b){
                return b.score - a.score;
            });
            state.trace = candidates.map(function(c, i){
                return (i === 0 ? 'SELECTED ':'NOT SELECTED ') + 'Action ' + c.score + ': ' + c.label;
            }).concat(state.trace);
            if (build && build.construction)state.trace.push('Site score: ' + build.score + '; ' + build.site.paths.length + ' new paths; spread ' + build.spread + '; spacing bonus ' + build.spatialBonus + '; future corridor ' + build.frontier + '; expansion bonus ' + build.growth);
            return candidates[0] || null;
        }
        // Handoff compares completed proposals with management without starting
        // another sliced search or forgetting work this round already finished.
        if(handoff)return finishDecision(handoff.build||null);
        var saved=!manual&&!state.dry?engines.engineCoordinator.readyBuild(s):null;
        if(saved){
            state.trace.unshift('Completed build mailbox: refreshed '+saved.label);
            var chosen=finishDecision(saved);
            if(chosen)return chosen;
            engines.engineCoordinator.consumeBuild(saved);
        }
        var build = null;
        if (engines.moduleSettings.autoBuild() || state.atm){
            engines.mapSurvey.tileCache = {};
            engines.designCache.designQuota = 1;
            try{
                build = engines.constructionPlanner.constructionPlan(s, onPlan && !manual ? function(plan){
                    if(engines.engineCoordinator.revision()===serviceRevision){onPlan(finishDecision(plan));return;}
                    // The preceding management action may have changed money,
                    // prices, research or demand while this search was suspended.
                    var prior=state.trace.slice(),fresh=engines.parkAnalysis.analyse(),cash=engines.reserves.projectBudget(fresh);
                    if(plan&&plan.construction&&!plan.expansionProject){
                        plan=engines.engineCoordinator.refreshBuild(plan,fresh);
                        if(!plan)prior.unshift('Interlude recheck: construction no longer viable');
                    }else if(plan&&(plan.networkExpansion||plan.landPurchase)){
                        plan=engines.investmentDecision.readyChoice(fresh,cash,true);
                    }else if(plan&&Number.isFinite(plan.budget)&&!fresh.noMoney&&plan.budget>cash){
                        // No stale larger cash envelope after an intervening action.
                        prior.unshift('Interlude recheck: project budget changed');plan=null;
                    }
                    var selected=decide(fresh,manual,onPlan,{build:plan});
                    state.trace=state.trace.concat(['Foreground search retained across independent services'],prior);
                    onPlan(selected);
                }:null);
            }finally{
                engines.mapSurvey.tileCache = null;
                engines.designCache.designQuota = null;
                engines.designCache.designTarget = null;
            }
        }
        return build === engines.workScheduler.PLAN_PENDING ? engines.workScheduler.PLAN_PENDING:finishDecision(build);
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        decide: decide
    });
}
