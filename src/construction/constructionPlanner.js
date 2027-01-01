/*
 * Autonomous Park AI v0.22.0 – construction/constructionPlanner
 * Project search transaction; private local search phases retain their closures.
 * Explicit dependencies: adaptiveQueue, anchorSurvey, buildPriority, buildVolume, catalogAudit, coasterEngineering, coasterMix, coasterStrategy, compactDesign, config, constructionCosts, constructionSpace, coordinates, corridorState, courseQuality, designCache, designExperience, designOptions, designShortlist, districtAcquisition, districtStrategy, entranceSeed, expansionPlanner, frontier, growthPolicy, guestAwareness, guestDemand, guestStatistics, importFailures, inventory, landPurchasePlanner, landSearchState, launchDesign, layoutOriginality, libraryJobs, localTracks, mapSurvey, moduleSettings, nativeCapabilities, nativeObjects, networkExpansion, parkHeatmap, parkState, pathGeometry, pathNetworkAnalysis, preparationPlanner, projectCredit, proximityAnalysis, qualityMemory, research, reserves, rideAccess, rideCatalog, rideDemand, rideQuota, rideRequirements, runtimeJobs, scenario, sitePreference, siteSearch, spaceAtlas, stagedCatalog, terrainDesign, trackCreativity, trackGeometry, trackLibrary, trackTerrain, verification, workScheduler, zoneSurvey
 * Private variables and functions remain in this motor closure.
 */
function createConstructionPlannerMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function constructionPlan(s, onPlan) {
        state.boatPermit = engines.rideDemand.boatHireChoice(Math.random);
        var p = engines.config.accessProfile(state.profile,s.guests,state.spaceMisses,map.size), inventory = engines.inventory.researchedRides(!engines.runtimeJobs.slicedRuntime), nativeInventory = inventory, atmOnly = !engines.moduleSettings.autoBuild(), atm = engines.guestDemand.atmDemand(s);
        if (atmOnly && (!state.atm || atm.count >= atm.target || !inventory || !inventory.some(function(r){
            return r.type === 'ride' && r.rideType === 45;
        })))return null;
        if (state.atm)state.trace.push('ATM: ' + atm.reason);
        var awareness=atmOnly?{services:{}}:engines.guestAwareness.survey(s), urgentServices=engines.guestAwareness.urgentTypes(awareness);
        var basics=atmOnly?{rows:[]}:engines.researchIntelligence.basics(), basicMissing={};
        if(!atmOnly&&(s.rides>0||s.guests>0))basics.rows.forEach(function(a){
            if(!a.buildMissing)return;
            basicMissing[a.type]=true;
            if(urgentServices.indexOf(a.type)<0)urgentServices.push(a.type);
        });
        if(Object.keys(basicMissing).length){
            state.trace.push('Missing researched basic facilities: '+basics.summary);
            // The staged inventory may still be cached just after a native unlock.
            nativeInventory=engines.inventory.researchedRides(true)||nativeInventory;
            inventory=nativeInventory;
        }
        var heatmap=atmOnly?null:engines.parkHeatmap.survey(), guestStats=atmOnly?null:engines.guestStatistics.survey();
        if(state.guestAwareness && !atmOnly)state.trace.push('Guest needs: '+engines.guestAwareness.summary(awareness));
        if (!atmOnly && state.trackSource === 1 && (!engines.localTracks.localTracks || !engines.localTracks.localTracks.designs || !engines.localTracks.localTracks.designs.length))state.trace.unshift('PREBUILT ONLY: no local track files imported; use Track Library Builder.html. No custom-coaster fallback.');
        var calendar = engines.rideQuota.quota(s.month, state.profile);
        state.trace.push(engines.rideQuota.quotaText());
        if (!inventory){
            state.buildNote = 'Research API unavailable';
            state.trace.push('Build blocked: research API unavailable');
            return null;
        }
        var cashBudget = engines.reserves.projectBudget(s), financing = engines.projectCredit.loanPlanning(s, cashBudget), budget = financing.budget;
        if (!s.noMoney && budget < 4000){
            state.buildNote = 'Saving for construction';
            state.trace.push('Build blocked: cap ' + engines.config.money(budget) + ' below ' + engines.config.money(4000));
            return null;
        }
        if(!atmOnly)engines.districtStrategy.reconcile(s,nativeInventory,budget);
        var commitment=atmOnly?null:engines.districtStrategy.activeArea();
        // Never gate all construction on the imported-library queue. Queue researched types
        // incrementally during the catalog pass, and use only already validated geometries.
        var indexLibrary = !atmOnly && engines.libraryJobs.mobileLibrary() && state.legacyTracks && state.trackSource !== 3;
        var asyncPlanning = engines.runtimeJobs.slicedRuntime && onPlan && state.running, scoped = null;
        if (asyncPlanning && !atmOnly && !state.dry){
            state.placementPass++;
            engines.growthPolicy.ensureLayoutSeed();
        }
        if (!atmOnly && engines.runtimeJobs.slicedRuntime){
            scoped = engines.stagedCatalog.stageCatalog(inventory, s, budget, calendar, !!(asyncPlanning && !state.dry), true);
            inventory = scoped.items;
            if(commitment&&commitment.intent)inventory=inventory.concat(nativeInventory.filter(function(r){
                return r.rideType===commitment.intent.type&&r.object===commitment.intent.object&&!inventory.some(function(a){return a.rideType===r.rideType&&a.object===r.object;});
            }));
            // Urgent researched essentials are never hidden by the staged catalog.
            if(urgentServices.length)inventory=inventory.concat(nativeInventory.filter(function(r){return urgentServices.indexOf(r.rideType)>=0&&!inventory.some(function(a){return a.rideType===r.rideType;});}));
        }
        var scenarioGoal = engines.scenario.scenarioObjective(), growthDemand = engines.scenario.scenarioGrowthNeeded(s), qualifiedObjects = {};
        if (growthDemand)state.trace.unshift('Scenario growth: buildable rides and connected expansion take precedence over repeated speculative searches');
        if (engines.scenario.objectiveCoaster(scenarioGoal))map.rides.forEach(function(r){
            if (engines.scenario.objectiveQualified(r, scenarioGoal))qualifiedObjects[engines.scenario.objectiveRideKey(r)] = true;
        });
        var scopedTypes = {}, nativeTypes = {};
        inventory.forEach(function(r){
            var old = scopedTypes[r.rideType];
            if (!old || engines.scenario.objectiveCoaster(scenarioGoal) && qualifiedObjects['obj:' + old.object] && !qualifiedObjects['obj:' + r.object])scopedTypes[r.rideType] = r;
        });
        nativeInventory.forEach(function(r){
            nativeTypes[r.rideType] = true;
        });
        if(indexLibrary){
            var admitted=engines.inventory.constructionInventory(),indexedTypes={};
            admitted.forEach(function(r){
                var k=engines.inventory.catalogKind(r.rideType);
                if(k&&k.cat==='rollercoaster'&&k.tracked&&!indexedTypes[k.type]&&engines.rideDemand.catalogBuildable(k,budget,calendar)){
                    indexedTypes[k.type]=true;
                    engines.trackLibrary.libraryDesigns(k);
                }
            });
            state.trace.push('Track library: independently queued research-compatible coaster types '+Object.keys(indexedTypes).length);
        }
        var needsRide = s.rides === 0, needsShop = !!(scoped && scoped.foundation && scoped.services.length && s.rides > 0) || !s.open && s.openRides > 0 && !map.rides.some(function(r){
            return (r.classification === 'stall' || r.classification === 'facility') && r.status === 'open';
        });
        var starterTypes = engines.rideCatalog.CATALOG.filter(function(k){
            return !k.nativeMechanismPending && !k.tracked && k.type !== 45 && k.estimate <= budget && !!scopedTypes[k.type] && !(state.cooldown[k.type] > state.cycles) && (needsShop ? !k.flat && (scoped && scoped.services.length ? scoped.services:engines.inventory.ESSENTIALS).indexOf(k.type) >= 0:k.flat);
        });
        // Only the opening phase gets the compact starter pass; every third failed
        // pass re-enables all designs, and established parks retain normal priorities.
        var starter = !!(asyncPlanning && !atmOnly && starterTypes.length && (needsShop || needsRide) && state.noSiteRounds % 3 !== 2);
        // A fully unlocked scenario can contain dozens of starter flat rides. Rotate
        // small, affordable choices only after failed searches; start with compact flats.
        if (starter && starterTypes.length > 3){
            starterTypes.sort(function(a, b){
                return a.estimate * (1 + .18 * engines.growthPolicy.layoutNoise(state.layoutSeed, "starter:" + a.type)) - b.estimate * (1 + .18 * engines.growthPolicy.layoutNoise(state.layoutSeed, "starter:" + b.type)) || a.type - b.type;
            });
            var offset = (state.noSiteRounds * 3) % starterTypes.length;
            starterTypes = starterTypes.slice(offset).concat(starterTypes.slice(0, offset)).slice(0, 3);
        }
        var flatRescue = asyncPlanning && !state.dry && engines.growthPolicy.recoveryNeedsFlat(s, starter, atmOnly);
        if (starter)state.trace.unshift('Startup: short search for ' + (needsShop ? 'an opening shop':'the first affordable attraction') + '; track indexing continues in background');
        var available = [], terrainCandidates = {}, i, j, k, r, counts = {}, rides = map.rides, cats = engines.research.categoryCounts();
        var policy = atmOnly || starter ? {pending:0, other:0, block:false, possible:false}:engines.rideDemand.coasterPolicy(s, budget, inventory);
        if (starter || scoped && scoped.foundation && s.openRides === 0)policy.block = false;
        var mix = engines.coasterMix.advice(s);
        var coasterFocus = !starter && !atmOnly && policy.eligible && mix.due;
        // Independent, alternating growth lane. A due coaster remains eligible
        // next pass, even if a rejected design or unfinished search persists.
        if (flatRescue) {
            nativeInventory.forEach(function(r){
                var k=engines.inventory.catalogKind(r.rideType);
                if(k&&k.flat&&!k.tracked&&!scopedTypes[k.type]){
                    scopedTypes[k.type]=r;
                    inventory.push(r);
                }
            });
            state.trace.unshift('Independent growth recovery: rank researched ordinary attractions before coaster geometry');
        }
        state.trace.unshift('Coaster mix: '+mix.coasters+'/'+mix.count+' '+mix.source+' | target 1 in '+mix.n+' | '+(mix.due?'priority increased':'flexible')+' | '+(policy.possible?'ready coaster type':policy.eligible?'coaster types awaiting geometry':'no currently eligible type'));
        if (state.profile === 2)state.trace.unshift('Coaster preference: ' + policy.pending + ' replacements | other ride attempts ' + policy.other + ' | coaster search misses ' + state.coasterSearchRounds + '/3 | ' + (policy.block ? 'coasters preferred; alternatives eligible':'lower rides permitted'));
        if(!atmOnly&&engines.districtAcquisition.hasPending()){
            var districtAccess=engines.districtAcquisition.pendingPlan(s,cashBudget);
            if(districtAccess&&engines.districtAcquisition.approved(districtAccess,s))return districtAccess;
            if(districtAccess&&!districtAccess.strategicInvestment&&!state.dry)engines.districtAcquisition.discard();
            if(engines.districtAcquisition.hasPending()){state.trace.unshift('Acquired district: waiting for protected access budget');return null;}
        }
        if (!atmOnly && state.expansionProject){
            var ep = state.expansionProject, es = ep.site, ei = ep.item, ek = ei.kind, st = engines.nativeObjects.objects('station').filter(function(o){
                return !!o;
            })[0];
            if(ep.accessPlan||ep.repair||ep.landPlan){
                var pending=engines.expansionProject.pending(ep,s,cashBudget);
                if(pending)return pending;
                // A temporary reserve or reroute wait does not clear ownership.
                if(state.expansionProject===ep&& (ep.accessPlan||ep.repair||ep.landPlan))return null;
                if(!state.expansionProject)return null;
            }
            if(ep.committed&&ep.phase==='building'){
                engines.expansionProject.release(ep,'interrupted native construction; existing ride preserved for inspection, no duplicate dispatch');return null;
            }
            if(ep.committed&&date.ticksElapsed<(ep.retryTick||0))return null;
            var committedBudget=ep.committed?engines.expansionProject.available(s):cashBudget;
            if(ep.committed&&!s.noMoney&&committedBudget<engines.constructionCosts.estimate(ek,ei.design,es,ep.z)+es.paths.length*120){state.trace.unshift('Committed '+ek.name+' waiting for remaining ride budget');return null;}
            var valid = engines.rideDemand.boatHireAllowed(ek) && !engines.qualityMemory.qualityHeld(ek) && (ek.type !== 45 || state.atm) && ep.profile === state.profile && engines.rideDemand.canAddRideType(ek, s, ep.committed?committedBudget:budget, rides) && engines.rideDemand.repeatAllowed(ek, s, ep.committed?committedBudget:budget, rides, nativeInventory) && nativeInventory.some(function(r){
                return r.type === 'ride' && r.rideType === ek.type && r.object === ei.object;
            }) && (ep.committed?committedBudget:budget) >= engines.constructionCosts.estimate(ek, ei.design, es, ep.z) + es.paths.length * 120 && (!ek.flat || !!st) && !!engines.pathGeometry.normal(es.anchor, ep.z) && (!ek.tracked || !engines.importFailures.importTrackBlocked(ek, ei.design) && !engines.importFailures.importSiteBlocked(ek, ei.design, es, ep.z) && engines.trackGeometry.designFits(ei.design, es.origin, es.dir, ep.z, ek)) && es.paths.every(function(t){
                return engines.pathGeometry.pathSpace(t.p, ep.z, !!t.queue);
            });
            if(valid&&!ek.tracked&&engines.buildVolume.projectSupportIssue(ep))valid=false;
            if(valid&&!ek.tracked)valid=(es.footprint||[]).every(function(pt){return ek.flat?engines.buildVolume.rideFootFree(pt,ep.z,ek):engines.buildVolume.shopFootFree(pt,ep.z,ek);});
            if(valid&&ep.network&&engines.verification.accessConflict(es,ep.z))valid=false;
            if (valid && engines.verification.portalConflict(es,ep.z))valid=false;
            if (valid && !engines.verification.reusedExitsValid(es, ep.z, true))valid = false;
            if (valid && !engines.courseQuality.enforceCourse(ek, ei.design))valid = false;
            if(valid&&!engines.coasterEngineering.siteGate(ek,ei.design,es,ep.z,ep.committed?committedBudget:budget,engines.constructionCosts.estimate(ek,ei.design,es,ep.z)).ok)valid=false;
            if (valid && ei.design && (ek.advanced || engines.rideDemand.flexibleTrack(ek))){
                var match = engines.layoutOriginality.compareLayouts(ek.type, ei.design, engines.layoutOriginality.layoutMetrics(ei.design));
                valid = !match.exact && !match.globalRejected && (ek.cat==='rollercoaster'||(!(state.profile === 2 && match.near) && !engines.designExperience.designStats(ek.type, ei.design).fail));
            }
            if (valid){
                es.design = ei.design || null;
                var reservedFunding = engines.projectCredit.projectFunding(ep.cashOnly ? {enabled:false, base:committedBudget}:financing, engines.constructionCosts.estimate(ek, ei.design, es, ep.z) + es.paths.length * 120 + (financing.enabled && ek.flat ? (es.portals || [es]).length * 400:0));
                if (!reservedFunding)valid = false; else return {finance:reservedFunding.finance, priority:ei.priority, construction:true, action:'ridecreate', args:{rideType:ek.type, rideObject:ei.object, entranceObject:st ? st.index:65535, colour1:0, colour2:0, inspectionInterval:2}, label:'Build reserved ' + ek.name + ' (' + engines.coordinates.key(es.origin) + ')', kind:ek, site:es, z:ep.z, key:'exp:' + ek.type + ':' + engines.coordinates.key(es.origin), score:235, budget:reservedFunding.budget, spread:0, spatialBonus:0, frontier:0, growth:0, expansionProject:ep};
            }
            engines.expansionProject.release(ep,'reserved attraction or live access no longer valid');
            state.trace.push('Reserved expansion project cancelled; orphan leaf cleanup queued');
        }
        var genTypes = !engines.scenario.guestPreference().gentle && !starter && !atmOnly && state.legacyTracks && state.selfReview && state.trackSource !== 1 ? engines.rideCatalog.CATALOG.filter(function(k){
            return k.advanced && (k.dynamicNative ? !!(engines.nativeCapabilities.nativeCapability(k.type) && engines.nativeCapabilities.nativeCapability(k.type).circuit):!k.importOnly) && engines.rideDemand.boatHireAllowed(k) && !engines.qualityMemory.qualityHeld(k) && engines.rideDemand.planningBudgetEligible(k, budget) && !(state.cooldown[k.type] > state.cycles) && inventory.some(function(r){
                return r.type === 'ride' && r.rideType === k.type;
            });
        }):[];
        genTypes = genTypes.filter(function(k){
            return engines.rideDemand.canAddRideType(k, s, budget, rides);
        });
        var waiting = genTypes.filter(function(k){
            var e = engines.designCache.freeDesignCache[k.type + ':' + state.profile];
            return !e || e.next < (state.profile === 2 ? 4:2) || state.cycles - e.round >= ((state.physicsFeedback[k.type] || {}).stalls ? 4:12);
        });
        var designRound = Math.max(0, state.cycles - 1), designIndex = designRound;
        if ((state.profile === 2 || coasterFocus) && waiting.some(function(k){
            return k.cat === 'rollercoaster';
        })){
            waiting = waiting.filter(function(k){
                return k.cat === 'rollercoaster';
            });
            // Every researched class gets its first geometry search before
            // repeating a preferred steel or high-support class.
            var fresh=waiting.filter(function(k){var e=engines.designCache.freeDesignCache[k.type+':'+state.profile];return !e||!e.next;});
            if(fresh.length)waiting=fresh;

        }
        engines.designCache.designTarget = waiting.length ? waiting[designIndex % waiting.length].type:null;
        for (i = 0; i < rides.length; i++){
            r = rides[i];
            counts[r.type] = (counts[r.type] || 0) + 1;
        }
        var savedTarget = engines.designCache.designTarget, remainingQuota = 1;
        function catalogOne(index,sourceOnly,partialOptions){
            var k = engines.rideCatalog.CATALOG[index], j, r;
            if (atmOnly && k.type !== 45 || k.type === 45 && !state.atm)return;
            if (starter && starterTypes.indexOf(k) < 0 && urgentServices.indexOf(k.type)<0)return;
            var target = engines.rideDemand.rideTypeTarget(k, s, budget, rides);
            // Shops, toilets, ATM and other services are demand-based, not attraction-capped.
            if (k.type === 32 || k.type === 35 || k.type === 48)target = scoped && scoped.foundation && scoped.services.indexOf(k.type) >= 0 ? 1:s.guests >= 150 ? Math.max(1, Math.ceil(s.guests / 500)):0;
            if (k.type === 45)target = atm.target;
            var need=awareness.services[k.type];
            if(need)target=Math.max(target,need.target);
            if(basicMissing[k.type])target=Math.max(1,target);
            var obj = engines.scenario.scenarioObjective();
            if (obj.type === 'monthlyFoodIncome' && (k.type === 28 || k.type === 30) && engines.scenario.objectiveMonthly(obj) < obj.income && s.guests >= 100)target = Math.max(target, Math.ceil(s.guests / 150));
            var count = counts[k.type] || 0, categoryCount = cats[k.cat] || 0;
            if (scoped && scoped.foundation && scoped.services.indexOf(k.type) >= 0 && target <= count && !rides.some(function(r){
                return r.type === k.type && r.status === 'open';
            }))target = count + 1;
            var score = (k.flat ? (s.rides === 0 ? 94:60) : (k.type === 32 || k.type === 35 || k.type === 45 || k.type === 48 ? 43:67)) + (count === 0 ? 15:0) - count * 12 - (k.flat ? (k.tracked ? Math.min(categoryCount, 2) * 5:categoryCount * 5):0) + engines.buildPriority.styleBias(k) + Math.min(20, Math.floor(s.guests / 100) * 3);
            var essentialBonus = scoped && scoped.foundation && scoped.services.indexOf(k.type) >= 0 ? 160:state.profile === 2 && s.rides > 0 && count === 0 && [28, 30, 36].indexOf(k.type) >= 0 ? 120:0;
            if (k.type === 45 && atm.urgent)essentialBonus += 180;
            if(basicMissing[k.type]||need && need.urgent)essentialBonus+=240;
            score += essentialBonus + engines.guestStatistics.demandBias(k,guestStats) + engines.gameMechanics.typeBias(k);
            var layoutBias = essentialBonus === 0 ? engines.growthPolicy.flatVarietyBias(k, state.placementPass, state.layoutSeed):0;
            score += layoutBias;
            var priority = basicMissing[k.type]||need && need.urgent ? 7 + (k.type===30?.2:0) : engines.buildPriority.varietyPriority(k, count, engines.buildPriority.buildPriority(k, essentialBonus > 0));
            if(k.cat==='rollercoaster' && !starter && !atmOnly && engines.scenario.scenarioBuildPriority(k,false)===null){
                priority=Math.min(4.85,priority+mix.boost);score+=Math.round(mix.boost*35);
            }
            if (k.flat && !engines.rideDemand.flexibleTrack(k) && count > 0){
                score -= 45;
            }
            if (state.profile === 2 && k.cat === 'rollercoaster' && count === 0)score += 65;
            score+=engines.districtStrategy.focusBonus(k,s);
            if(commitment&&engines.districtStrategy.matches(commitment,k)){score+=85;priority=Math.max(priority,4.9);}
            var item = scopedTypes[k.type] || null;
            if(commitment&&engines.districtStrategy.matches(commitment,k))item=inventory.filter(function(r){return r.rideType===k.type&&r.object===commitment.intent.object;})[0]||item;
            var reason = k.nativeMechanismPending ? 'native placement mechanism not implemented':!engines.rideDemand.boatHireAllowed(k) ? 'Boat Hire automatic placement: 0.0000001% lottery not selected':engines.qualityMemory.qualityHeld(k) ? engines.qualityMemory.qualityHoldText(k):state.cooldown[k.type] > state.cycles ? 'recovery cooldown':k.tracked && !state.legacyTracks ? 'tracked rides disabled':!item ? (nativeTypes[k.type] ? 'not in this catalog batch':'not researched'):k.advanced && !state.selfReview ? 'coasters/water require automatic test review':count >= target ? (k.flat ? (engines.rideDemand.flexibleTrack(k) ? 'repeat held: measured profit / demand':count >= engines.config.RULES.rideTypeCap ? 'ride type hard cap (2)':'duplicate held: open ride needs 10 min queue'):'target met'):!engines.rideDemand.repeatAllowed(k, s, budget, rides, nativeInventory) ? 'repeat held: evaluate other tracked types first':!engines.rideDemand.planningBudgetEligible(k, budget) ? 'budget too low':engines.rideDemand.kindUnavailable(k) ? (engines.libraryJobs.libraryPending(k) ? 'track indexing pending':'track geometry unavailable'):'eligible';
            engines.catalogAudit.rank(k,sourceOnly,reason,null,null);
            state.trace.push(k.name + ': ' + score + ' | ' + reason + ' | est ' + engines.config.money(k.estimate));
            state.trace.push('  ' + k.cat + ' | owned ' + count + '/' + target + ' | category ' + categoryCount + (state.profile === 2 ? ' | build priority ' + priority:''));
            state.trace.push('  score: base ' + (k.flat ? (s.rides === 0 ? 94:60):(k.type === 32 || k.type === 35 || k.type === 45 || k.type === 48 ? 43:67)) + ' + novelty ' + (count === 0 ? 15:0) + ' - copies ' + count * 12 + ' - category ' + (k.flat ? (k.tracked ? Math.min(categoryCount, 2) * 5:categoryCount * 5):0) + ' + style ' + engines.buildPriority.styleBias(k) + ' + guests ' + Math.min(20, Math.floor(s.guests / 100) * 3) + ' + essential ' + essentialBonus + ' + flat variety ' + layoutBias.toFixed(1));
            if (reason === 'track geometry unavailable' && !engines.libraryJobs.libraryPending(k))engines.rideDemand.noteAlternative(k, s, budget, rides);
            if (reason === 'eligible'){
                // Track-type eligibility does not depend on a pre-generated layout.
                if (sourceOnly!=='prebuilt' && asyncPlanning && !starter && !atmOnly && state.profile === 2 && !engines.scenario.guestPreference().gentle && engines.terrainDesign.terrainDesignAllowed(k) && engines.terrainDesign.terrainMaxPieces(k, budget) >= engines.terrainDesign.terrainMinimum(k)){
                    terrainCandidates[k.type] = {kind:k, object:item.object, score:score + (engines.scenario.objectiveCoaster(scenarioGoal) && !qualifiedObjects['obj:' + item.object] ? 90:0), priority:priority};
                }
                if (k.tracked){
                    var options = partialOptions||engines.designOptions.designOptions(k, budget,sourceOnly);
                    state.trace.push(k.name + ' '+(sourceOnly||'mixed')+' geometry: '+options.filter(function(o){return o.design.composedCourse;}).length+' composed | '+options.filter(function(o){return !o.design.library;}).length+' own | '+options.filter(function(o){return o.design.library;}).length+' imports | free search '+engines.designCache.status(k));
                    state.trace.push(k.name + ' design candidates (duplicate/failed layouts excluded): ' + options.length + (state.designGoals[k.type] ? ' | learned goal ' + state.designGoals[k.type].direction + '; previous hill ' + state.designGoals[k.type].hill:''));
                    options.slice(0, 5).forEach(function(o){
                        state.trace.push('Design ' + o.design.signature + ' score ' + o.score.toFixed(1) + (o.metrics ? ' | ' + engines.layoutOriginality.creativityText(o.metrics, o.novelty):'') + ' | samples ' + o.stats.n + ' | failures ' + o.stats.fail + ' | est ' + engines.config.money(engines.constructionCosts.estimate(k, o.design)));
                    });
                    // Rank before fitting. Aggressive does not get a cheap oval merely because it fits sooner.
                    var shortlist = engines.designShortlist.designShortlist(k, options, engines.scenario.guestPreference().gentle ? 0:state.profile, Math.max(state.noSiteRounds, state.rideDryRounds));
                    if (k.advanced && state.profile === 2)state.trace.push('Creative search: ' + shortlist.length + ' shortlisted | profile ' + engines.trackGeometry.trackProfile(k.type).name + ' | compact own ' + shortlist.filter(function(o){
                        return o.design.compactCreative;
                    }).length + ' | measured-test exploration active');
                    var beforeTypes = available.length;
                    shortlist.forEach(function(o){
                        if (o.design.vehicleObject != null && !inventory.some(function(r){
                            return r.type === 'ride' && r.rideType === k.type && r.object === o.design.vehicleObject;
                        }))return;
                        if(o.design.libraryVehicleFallback)state.trace.push('Import '+o.design.libraryName+': source vehicle '+o.design.libraryVehicle+' unavailable; use researched same-type object '+item.object+' and native retest');
                        available.push({kind:k, object:o.design.vehicleObject == null ? item.object:o.design.vehicleObject, score:score + (o.score - 55) * .35 + (engines.scenario.objectiveCoaster(scenarioGoal) && k.cat === 'rollercoaster' && !qualifiedObjects['obj:' + (o.design.vehicleObject == null ? item.object:o.design.vehicleObject)] ? 90:0), priority:priority, design:o.design,experiment:!!o.experiment});
                    });
                    engines.catalogAudit.rank(k,sourceOnly,reason,options.length,available.length-beforeTypes);
                    if (sourceOnly!=='prebuilt' && available.length === beforeTypes && !available.some(function(it){return it.kind.type===k.type;}) && !engines.libraryJobs.libraryPending(k) && engines.designCache.status(k).indexOf('queued/running')!==0)engines.rideDemand.noteAlternative(k, s, budget, rides);
                }else available.push({kind:k, object:item.object, score:score, priority:priority});
            }
        }
        function afterCatalog(){
            Object.keys(scopedTypes).forEach(function(t){
                if (!engines.inventory.catalogByType[t])state.trace.push('Ride type ' + t + ': no compatible construction profile yet');
            });
            // Ordinary coaster priority must not wait on geometry which isn't ready.
            // Replacement debt is a preference, not a calendar reservation.
            if (asyncPlanning && policy.block){
                if (available.some(function(item){
                    return item.kind.cat === 'rollercoaster';
                }))state.trace.unshift('Soft coaster priority: keep feasible alternative rides eligible; rank coasters first');
                else state.trace.unshift('No ready coaster candidate this round: compact rides/services may proceed while indexing continues');
            }
            available.sort(engines.buildPriority.compareBuild);
            if(asyncPlanning&&!atmOnly&&!state.dry){
                engines.networkExpansion.request(available,p,cashBudget,s);
                // Site and access proposals are compared rather than forced by failed-round counts.
            }
            var station = engines.nativeObjects.objects('station').filter(function(o){
                return !!o;
            })[0];
            var total = map.size.x * map.size.y, n = Math.min(engines.runtimeJobs.slicedRuntime ? 512:engines.config.SCAN_BUDGET, total), best = null, anchors = 0, validSites = 0, blockedSites = 0, bestByType = {}, checkedTypes = {}, crossCache = {}, terrainRiskCache = {}, engineeringRejected={};
            engines.rideAccess.connectionCache = {};
            var centres = state.centres.slice();
            rides.forEach(function(r){
                (r.stations || []).forEach(function(st){
                    if (st.start && engines.mapSurvey.inside(Math.floor(st.start.x / 32), Math.floor(st.start.y / 32)))centres.push({x:Math.floor(st.start.x / 32), y:Math.floor(st.start.y / 32)});
                });
            });
            var localPoints = [], localAt = 0, localSeen = {};
            // Resume an actual paid-for district after a plugin reload. A cold
            // cache must not send its first survey to an unrelated map corner.
            var resumeDistrict = asyncPlanning && !atmOnly ? engines.districtStrategy.activeArea():null;
            if (resumeDistrict && engines.mapSurvey.flatPath(engines.mapSurvey.elements(resumeDistrict.p.x, resumeDistrict.p.y), true, resumeDistrict.z)){
                var rp = resumeDistrict.p;
                state.anchorCache[engines.coordinates.key(rp) + ':' + resumeDistrict.z] = {x:rp.x, y:rp.y, z:resumeDistrict.z};
                for (var rx = - 5; rx <= 5; rx++)for (var ry = - 5; ry <= 5; ry++){
                    var near = {x:rp.x + rx, y:rp.y + ry}, nk = engines.coordinates.key(near);
                    if (engines.mapSurvey.inside(near.x, near.y) && !localSeen[nk]){
                        localSeen[nk] = true;
                        localPoints.push(near);
                    }
                }
            }
            var mapBase=state.cursor, scan = [], mapAt = 0, zonesToSurvey = [], zoneAt = 0, anchorKeys = null, anchorAt = 0, seenAnchors = {}, gatePlan = null;
            var foundationSearch = !!(asyncPlanning && !atmOnly && scoped && scoped.foundation && nativeInventory.length);
            var quickMap = !!((state.placementPass || state.cycles) % 4 !== 0 && (starter && state.noSiteRounds < 2 || foundationSearch && state.noSiteRounds < 2 || asyncPlanning && state.profile === 2 && (state.noSiteRounds === 0 || engines.growthPolicy.fastRecoveryRound(starter, atmOnly)) && Object.keys(state.anchorCache).length)), seekPath = !!(asyncPlanning && (available.length || Object.keys(terrainCandidates).length || foundationSearch) && !Object.keys(state.anchorCache).length), firstAnchorAt = - 1;
            if (asyncPlanning && !seekPath && Object.keys(state.anchorCache).length){
                var known = Object.keys(state.anchorCache), off = (state.cycles * 4) % known.length;
                known.slice(off).concat(known.slice(0, off)).slice(0, 3).forEach(function(k){
                    var a = state.anchorCache[k];
                    for (var dx = - 4; dx <= 4; dx++)for (var dy = - 4; dy <= 4; dy++){
                        var pt = {x:a.x + dx, y:a.y + dy}, id = engines.coordinates.key(pt);
                        if (!localSeen[id] && engines.mapSurvey.inside(pt.x, pt.y)){
                            localSeen[id] = true;
                            localPoints.push(pt);
                        }
                    }
                });
                n = engines.anchorSurvey.surveyBudget(total, quickMap, state.profile, state.noSiteRounds);
            }
            function discoverPoint(pt){
                if (!engines.mapSurvey.inside(pt.x, pt.y))return;
                var es = engines.mapSurvey.elements(pt.x, pt.y);
                if (asyncPlanning && !atmOnly)engines.spaceAtlas.atlasObserve(pt, es);
                es.forEach(function(e){
                    if (e.type === 'footpath' && engines.mapSurvey.flatPath(es, true, e.baseZ))state.anchorCache[engines.coordinates.key(pt) + ':' + e.baseZ] = {x:pt.x, y:pt.y, z:e.baseZ};
                });
                if (!atmOnly && !gatePlan && es.some(function(e){
                    return e.type === 'entrance' && e.sequence === 0;
                }) && !Object.keys(state.anchorCache).length){
                    var g = engines.entranceSeed.parkGateAt(pt);
                    if (g)gatePlan = engines.entranceSeed.seedEntrancePlan(g, cashBudget);
                }
            }
            // New scenarios usually open the camera around their entrance. Find a nearby
            // owned path in small rings first; if none exists, still scan the whole map.
            var viewSeed = null, viewRing = 0, viewAt = 0, viewPoints = null;
            if (seekPath && typeof ui !== 'undefined' && ui.mainViewport && typeof ui.mainViewport.getCentrePosition === 'function'){
                try{
                    var vc = ui.mainViewport.getCentrePosition();
                    if (vc && isFinite(vc.x) && isFinite(vc.y))viewSeed = {x:Math.floor(vc.x / 32), y:Math.floor(vc.y / 32)};
                }catch (e){
                }
            }
            function viewSearch(){
                var start = Date.now(), count = 0;
                while (viewSeed && viewRing <= 12 && count < 48 && Date.now() - start < 4){
                    if (!viewPoints){
                        viewPoints = [];
                        var r = viewRing;
                        if (!r)viewPoints.push(viewSeed); else {
                            for (var x = - r; x <= r; x++){
                                viewPoints.push({x:viewSeed.x + x, y:viewSeed.y - r});
                                viewPoints.push({x:viewSeed.x + x, y:viewSeed.y + r});
                            }
                            for (var y = 1 - r; y < r; y++){
                                viewPoints.push({x:viewSeed.x - r, y:viewSeed.y + y});
                                viewPoints.push({x:viewSeed.x + r, y:viewSeed.y + y});
                            }
                        }
                        viewAt = 0;
                    }
                    while (viewAt < viewPoints.length && count < 48 && Date.now() - start < 4){
                        discoverPoint(viewPoints[viewAt++]);
                        count++;
                    }
                    if (viewAt >= viewPoints.length){
                        viewRing++;
                        viewPoints = null;
                    }
                    if (gatePlan && s.rides === 0){
                        viewSeed = null;
                        seekPath = false;
                        n = 0;
                        return;
                    }
                    if (Object.keys(state.anchorCache).length && viewRing >= 3){
                        viewSeed = null;
                        seekPath = false;
                        if (quickMap)n = 0; else {
                            var seed = state.anchorCache[Object.keys(state.anchorCache)[0]];
                            for (var dx = - 6; dx <= 6; dx += 6)for (var dy = - 6; dy <= 6; dy += 6)zonesToSurvey.push({x:seed.x + dx, y:seed.y + dy});
                        }
                        return;
                    }
                }
                if (viewRing > 12)viewSeed = null;
            }
            function discoverTile(index){
                var ix = (mapBase + index) % total, pt = {x:ix % map.size.x, y:Math.floor(ix / map.size.x)};
                discoverPoint(pt);
                if (gatePlan && s.rides === 0 && !Object.keys(state.anchorCache).length){
                    n = index + 1;
                    seekPath = false;
                }
                if (seekPath && firstAnchorAt < 0 && Object.keys(state.anchorCache).length){
                    firstAnchorAt = index;
                    n = Math.min(total, quickMap ? index + 49:Math.max(index + 129, 512));
                }
                if (!quickMap && !atmOnly && pt.x % 6 === 0 && pt.y % 6 === 0 && (!seekPath || firstAnchorAt >= 0))zonesToSurvey.push(pt);
            }
            function checkAnchor(k){
                var a = state.anchorCache[k], m = engines.mapSurvey.flatPath(engines.mapSurvey.elements(a.x, a.y), true, a.z);
                if (m){
                    var ak = engines.coordinates.key(a) + ':' + m.z;
                    if (!seenAnchors[ak]){
                        seenAnchors[ak] = true;
                        var anchor = {x:a.x, y:a.y, z:m.z};
                        anchor.roomScore = engines.anchorSurvey.anchorSpaceScore(anchor);
                        scan.push(anchor);
                    }
                }else delete state.anchorCache[k];
            }
            function afterMap(){
                var allAnchors = scan.length;
                if (!allAnchors && gatePlan && engines.entranceSeed.sameGate(gatePlan.seedGate)){
                    state.cursor = (mapBase + n) % total;
                    state.noSiteRounds = 0;
                    state.buildNote = gatePlan.label;
                    return gatePlan;
                }
                var district = engines.districtStrategy.activeArea();
                if (district)state.trace.unshift('Reserved expansion district near ' + engines.coordinates.key(district.p) + ' | ' + district.room + ' sampled clear tiles');
                var sample = engines.runtimeJobs.slicedRuntime ? Math.min(8, 4 + Math.floor(state.noSiteRounds / 2)):[12, 12, 16][state.profile] + Math.min(16, Math.floor(state.noSiteRounds / 3) * 4);
                if (asyncPlanning && state.profile === 2 && state.growthRecoveryPending)sample = Math.max(sample, 8);
                var allScan = engines.anchorSurvey.prioritizeAnchors(scan, state.cycles, state.noSiteRounds);
                if(urgentServices.length && !district){
                    allScan=allScan.map(function(a){return {anchor:a,score:urgentServices.reduce(function(n,t){
                        return Math.max(n,engines.guestAwareness.siteBias(awareness,t,{origin:a}));
                    },0)};}).sort(function(a,b){return b.score-a.score;}).map(function(a){return a.anchor;});
                }
                if (district){
                    var diverse = allScan.slice();
                    allScan.sort(function(a, b){
                        return engines.coordinates.dist(a, district.p) - engines.coordinates.dist(b, district.p);
                    });
                    if (asyncPlanning && state.profile === 2 && (state.noSiteRounds >= 2 || state.growthRecoveryPending)){
                        var local = allScan.slice(0, 4);
                        allScan = local.concat(diverse.filter(function(a){
                            return local.indexOf(a) < 0;
                        }));
                    }
                }
                if (state.landing && state.landing.until >= state.cycles){
                    var lp = state.landing.p, m = engines.mapSurvey.flatPath(engines.mapSurvey.elements(lp.x, lp.y), true, lp.z);
                    if (m){
                        allScan = allScan.filter(function(a){
                            return !engines.coordinates.same(a, lp) || a.z !== m.z;
                        });
                        allScan.unshift({x:lp.x, y:lp.y, z:m.z});
                    }
                }
                if(state.compactGrowth&&!district&&!urgentServices.length)allScan=engines.sitePreference.prioritize(allScan,centres,sample,state.noSiteRounds);
                scan = allScan.slice(0, sample);
                var tightPark = !atmOnly && scan.length > 0 && (state.noSiteRounds >= 1 || state.spaceMisses >= 1 || state.rideDryRounds >= 2 || scan.every(function(a){
                    return (a.roomScore || 0) <= 8;
                })), compactItems = tightPark ? engines.designShortlist.compactChoices(available):[], compactProbeTests = 0;
                if (tightPark)state.trace.unshift('Compact placement: prioritize small footprints, corner queues and existing exits | ' + state.rideDryRounds + ' eligible searches since last built attraction');
                if (state.noSiteRounds >= 6)state.trace.unshift('Adaptive search: ' + Object.keys(engines.zoneSurvey.globalZones).length + ' height-layer zones; rotating distant frontiers');
                // Independently plan LAND for a researched ride intention even if
                // its exact geometry has not been generated. No purchase here.
                if(asyncPlanning&&!atmOnly&&allScan.length&&engines.acquisitionAvailability.allowed()){
                    var intentions=engines.districtAcquisition.candidates(nativeInventory,s,cashBudget);
                    if(intentions.length&&(tightPark||engines.scenarioLearning.expansionSignal(s))&&engines.landSearchState.enqueue(intentions,allScan,p,cashBudget,s,false,true,engines.investmentDecision.canExplore(available.filter(function(it){return it.kind.cat===intentions[0].kind.cat;}),cashBudget)))
                        state.trace.unshift('Strategic district lane: researched attraction intent, exact layout optional');
                }
                if (!available.length && !Object.keys(terrainCandidates).length){
                    var reserved=atmOnly?null:engines.investmentDecision.readyChoice(s,cashBudget,true);
                    if(reserved)return reserved;
                    state.cursor = (mapBase + n) % total;
                    engines.growthPolicy.notePlacementRound(null, []);
                    if (asyncPlanning && !state.dry)engines.growthPolicy.noteCoasterSearch(policy.eligible, true);
                    state.buildNote = engines.libraryJobs.libraryJobs.length ? 'Indexing ' + engines.libraryJobs.libraryJobs.reduce(function(n, j){
                        return n + j.records.length - j.at;
                    }, 0) + ' tracked designs; no eligible site candidate yet':engines.designCache.designJob ? 'Design search in progress; map scan continues':'No eligible design yet; scanning other zones';
                    state.trace.unshift('Site scan: ' + n + ' tiles; ' + allAnchors + ' cached anchors; waiting for eligible designs');
                    return null;
                }
                // Scan top five types and three rotating alternatives, not all geometries at every anchor.
                var types = [];
                available.forEach(function(a){
                    if (types.indexOf(a.kind.type) < 0)types.push(a.kind.type);
                });
                var scanTypes = types;
                if (engines.runtimeJobs.slicedRuntime && types.length > 3){
                    var rotating = types.slice(1), rot = ((state.cycles - 1) * 2) % rotating.length;
                    scanTypes = types.slice(0, 1).concat(rotating.slice(rot).concat(rotating.slice(0, rot)).slice(0, 2));
                }else if (types.length > 8){
                    var tail = types.slice(5), start = ((state.cycles - 1) * 3) % tail.length;
                    scanTypes = types.slice(0, 5).concat(tail.slice(start).concat(tail.slice(0, start)).slice(0, 3));
                }
                var scanItems = available.filter(function(a){
                    return scanTypes.indexOf(a.kind.type) >= 0;
                });
                if (tightPark){
                    scanItems = compactItems.concat(scanItems).filter(function(a, i, arr){
                        return arr.indexOf(a) === i;
                    });
                    compactItems.forEach(function(it){
                        if (scanTypes.indexOf(it.kind.type) < 0)scanTypes.push(it.kind.type);
                    });
                }
                function scoreSites(item, a, ss){
                    if (!asyncPlanning)checkedTypes[item.kind.type] = item.kind;
                    for (var l = 0; l < ss.length; l++){
                        var site = ss[l];
                        if(engines.workScheduler.workOnce("gate-anchor:"+engines.coordinates.key(site.anchor)+":"+a.z,function(){return engines.networkExpansion.anchorConnected(site.anchor,a.z);})===false)continue;
                        if (atmOnly && site.paths.length || !engines.courseQuality.enforceCourse(item.kind, item.design))continue;
                        site.design = item.design || null;
                        var id = item.kind.type + (site.design ? ":" + site.design.signature:"") + ':' + site.origin.x + ',' + site.origin.y + ',' + site.dir + ':Z' + a.z + (site.en ? ':' + engines.coordinates.key(site.en) + ':' + engines.coordinates.key(site.ex):'');
                        if (state.blocked[id] > state.cycles || engines.importFailures.importSiteBlocked(item.kind, site.design, site, a.z) || !engines.verification.reusedExitsValid(site, a.z, false) || site.design && site.design.nativeImport && engines.verification.accessConflict(site, a.z)){
                            blockedSites++;
                            continue;
                        }
                        var spread = centres.length ? Math.min(22, centres.reduce(function(m, c){
                            return Math.min(m, engines.coordinates.dist(c, site.origin));
                        }, 999)):0;
                        var bonus = Math.min(10, spread) * (item.kind.flat ? 3:1.5) + Math.max(0, spread - 10) * (item.kind.flat ? 2:1);
                        if(state.compactGrowth&&!district&&!urgentServices.length&&centres.length)bonus=engines.sitePreference.score(engines.sitePreference.distance(site.en||site.origin,centres),state.noSiteRounds);
                        var frontier = engines.frontier.futureFrontier(site, a.z);
                        var growth = centres.length && item.kind.flat ? Math.min(site.preCount, 5) * 2:0;
                        var score = item.score + bonus + growth + (district && (!district.intent||engines.districtStrategy.matches(district,item.kind,item.object)) && engines.coordinates.dist(site.anchor, district.p) <= 6 ? 75:0) + (item.kind.type === 45 && atm.spots.length ? Math.min(90, atm.spots.reduce(function(v, g){
                            return v + Math.max(0, 20 - engines.coordinates.dist(g, site.origin));
                        }, 0)):0) - (frontier < 2 ? (2 - frontier) * (site.compact ? 3:18):0) - site.paths.length * (centres.length ? 1:2) + site.paths.filter(function(s){
                            return s.queue;
                        }).length * 3 - (site.queue && engines.coordinates.dist(site.queue, site.exit) === 1 ? 2:0);
                        score+=engines.adaptiveQueue.placementBias(item.kind,site,s.guests);
                        var estimated = engines.workScheduler.workOnce("site-cost:" + id, function(){
                            return engines.constructionCosts.estimate(item.kind, site.design, site, a.z);
                        }) + site.paths.length * 120 + (financing.enabled && item.kind.flat ? (site.portals || [site]).length * 400:0), funding = engines.projectCredit.projectFunding(financing, estimated);
                        if (!funding)continue;
                        score += engines.guestAwareness.siteBias(awareness,item.kind.type,site);
                        score += engines.parkHeatmap.siteBias(heatmap,item.kind.type,site);
                        if(state.pathNetworkAnalysis)score += engines.pathNetworkAnalysis.siteBias(site,a.z);
                        if (state.profile === 1)score -= funding.rank * 12;
                        if (item.priority < 5)score += engines.growthPolicy.flatSiteVariety(item.kind, site, a.z, state.placementPass, state.layoutSeed);
                        var xyzUsage=null, sourceContext=null;
                        if(site.design&&item.kind.cat==='rollercoaster'){
                            xyzUsage=engines.workScheduler.workOnce('xyz:'+id,function(){return engines.constructionSpace.routeUsage(site.design,site.origin,site.dir,a.z,item.kind);});
                            score+=Math.min(42,xyzUsage.crossing*4+Math.min(xyzUsage.raised,xyzUsage.sunken)*2+xyzUsage.water)*(state.profile===2?1:.5);
                            sourceContext=engines.workScheduler.workOnce('design-source:'+id,function(){return engines.coasterStrategy.siteBias(item.kind,site.design,site,a.z,xyzUsage);});
                            score+=sourceContext.score;
                            var engineering=engines.workScheduler.workOnce('engineering:'+id,function(){return engines.coasterEngineering.siteGate(item.kind,site.design,site,a.z,budget,estimated,sourceContext);});
                            if(!engineering.ok){blockedSites++;if(!engineeringRejected[item.kind.type]){engineeringRejected[item.kind.type]=true;state.trace.push('Engineering rejects '+item.kind.name+': '+engineering.reason+' | '+engines.coasterEngineering.summary(item.kind.type));}continue;}
                            score+=engineering.score;
                            sourceContext.engineering=engineering.reason;
                        }
                        if (state.profile === 2 && site.design && item.kind.cat === 'rollercoaster'){
                            // Exact clearance is already checked by designFits. Reuse the bounded
                            // XYZ survey for the optional crossing preference; never rescan the whole course.
                            score += Math.min(12,xyzUsage?xyzUsage.crossing:0) * 9;
                        }
                        if (site.design){
                            var tk = site.design.signature + ':' + engines.coordinates.key(site.origin) + ':' + site.dir + ':' + a.z;
                            if (terrainRiskCache[tk] === undefined)terrainRiskCache[tk] = engines.trackTerrain.trackTerrainRisk(site.design, site.origin, site.dir, a.z);
                            score -= terrainRiskCache[tk] * (state.terrainWork ? 1:3);
                            if(state.proximityAnalysis)score += engines.workScheduler.workOnce('proximity:'+tk,function(){return engines.proximityAnalysis.score(item.kind,site,a.z);});
                            if(state.rideStatRequirements&&site.design.terrainCreative)score += engines.workScheduler.workOnce('rating-requirements:'+item.kind.type+':'+site.design.signature,function(){return engines.rideRequirements.score(item.kind,site.design);});
                            if(state.trackCreativity)score += engines.workScheduler.workOnce('creative-terrain:'+tk,function(){return engines.trackCreativity.terrainBonus(item.kind,site,a.z);});
                        }
                        validSites++;
                        if (!bestByType[item.kind.type] || bestByType[item.kind.type].score < score)bestByType[item.kind.type] = {score:score, x:site.origin.x, y:site.origin.y, paths:site.paths.length, spread:spread, frontier:frontier};
                        var courseScore = item.kind.cat === 'rollercoaster' && site.design && !site.design.openTrack ? engines.courseQuality.coasterCourseQuality(item.kind, site.design).score:undefined;
                        if (state.profile === 2 && courseScore !== undefined)score += courseScore * 1.1;
                        if(engines.districtStrategy.conflict(item.kind,site,a.z,item.object)||engines.districtStrategy.reserveConflict(item.kind,estimated,s,cashBudget,item.priority))continue;
                        var candidate = {decisionItem:item,estimatedCost:estimated,xyzUsage:xyzUsage,sourceContext:sourceContext,courseScore:courseScore,experiment:!!item.experiment, fundingRank:funding.rank, finance:funding.finance, priority:item.priority, construction:true, action:'ridecreate', args:{rideType:item.kind.type, rideObject:item.object, entranceObject:station ? station.index:65535, colour1:0, colour2:0, inspectionInterval:2}, label:'Build ' + item.kind.name + (site.design && site.design.library ? ' [' + site.design.libraryName + ']':site.design && site.design.openTrack ? ' [' + engines.launchDesign.modeName(site.design.operatingMode) + ']':site.design && site.design.terrainCreative ? ' [AI terrain design]':site.design && site.design.compactCreative ? ' [AI compact design]':'') + ' (' + site.origin.x + ', ' + site.origin.y + ', Z ' + a.z + ')', kind:item.kind, site:site, z:a.z, key:id, score:score, budget:funding.budget, spread:spread, spatialBonus:bonus, frontier:frontier, growth:growth};
                        if (!best || (state.profile === 0 && funding.rank !== best.fundingRank ? funding.rank < best.fundingRank:engines.buildPriority.preferCourseSite({kind:item.kind, priority:item.priority, score:score, courseScore:courseScore,experiment:!!item.experiment}, best)))best=candidate;
                        engines.investmentDecision.noteOwned(candidate);
                    }
                }
                function scanSynchronously(){
                    for (i = 0; i < scan.length; i++){
                        var anchor = scan[i], a = engines.mapSurvey.flatPath(engines.mapSurvey.elements(anchor.x, anchor.y), true, anchor.z);
                        if (!a)continue;
                        anchors++;
                        var siteCache = {};
                        for (j = 0; j < scanItems.length; j++){
                            var item = scanItems[j];
                            if (item.kind.flat && !station)continue;
                            engines.designCache.activeDesign = item.design || null;
                            var cacheKey = item.kind.flat ? item.kind.type + ':' + item.kind.piece + (engines.designCache.activeDesign ? ':' + engines.designCache.activeDesign.signature:''):'shop', ss = siteCache[cacheKey] || (siteCache[cacheKey] = engines.siteSearch.expandedSites(item.kind, anchor, a, p, centres.length > 0));
                            scoreSites(item, a, ss);
                        }
                    }
                    return finishScan();
                }
                function scanAsync(){
                    var ai = 0, ji = 0, ti = 0, tasks = [], root = null, a = null, selected = scanItems;
                    // Keep a rotating small shortlist per type on each search; all candidates remain eligible.
                    var group = {};
                    selected = selected.filter(function(item){
                        var g = group[item.kind.type] || (group[item.kind.type] = []);
                        g.push(item);
                        return true;
                    });
                    selected = [];
                    Object.keys(group).forEach(function(k){
                        var g = group[k], ix = g.length > 1 ? 1 + (state.cycles - 1) % (g.length - 1):0;
                        selected.push(g[0]);
                        if (ix)selected.push(g[ix]);
                        var recovery = g.filter(function(it){
                            return it.design && it.design.compactCreative;
                        })[0];
                        if (recovery && selected.indexOf(recovery) < 0)selected.push(recovery);
                    });
                    selected.sort(engines.buildPriority.compareBuild);
                    // Repeated failed rounds rotate the first candidate as well as roots.
                    // Score ranking itself remains unchanged.
                    if (!starter && state.noSiteRounds >= 2 && selected.length > 1){
                        var typesToTry = [];
                        selected.forEach(function(it, i){
                            if (i === 0 || !selected.slice(0, i).some(function(prev){
                                return prev.kind.type === it.kind.type;
                            }))typesToTry.push(i);
                        });
                        var alternate = typesToTry[state.noSiteRounds % typesToTry.length];
                        if (alternate > 0)selected = selected.slice(alternate).concat(selected.slice(0, alternate));
                    }
                    scan = scan.slice(0, Math.min(scan.length, 8));
                    var recoveryFast = engines.growthPolicy.fastRecoveryRound(starter, atmOnly), extra = Math.min(state.profile === 2 ? 2:3, Math.floor(state.noSiteRounds / 3)), taskBudget = recoveryFast ? 60:[160, 120, 80][state.profile] + extra * 40, missBudget = recoveryFast ? 160:[420, 320, 240][state.profile] + extra * 120;
                    if (recoveryFast)state.trace.unshift('Recovery cadence: quick ready-ride / district pass; extended coaster exploration rotates next round');
                    var work = null, taskConnections = {}, ss = null, scoreAt = 0, searchStarted = date.ticksElapsed, taskStarted = searchStarted, earlyReadyPass = false, earlyReadyTried = false;
                    var probes = [], probeRoots = {}, probeAt = 0, probeWork = null, probeSites = null, probeScore = 0, probeStart = date.ticksElapsed, probeTaskStart = probeStart;
                    var creativeItems = !starter && !atmOnly && station && (tightPark || growthDemand || coasterFocus || state.coasterSearchRounds >= 1) ? engines.designShortlist.creativeProbeChoices(available, state.cycles):[], creativeProbes = [], creativePass = creativeItems.length > 0;
                    // Spend a bounded independent pass on researched coaster types: the
                    // prebuilt gets its chance, yet an expensive/ill-fitting one cannot
                    // prevent a procedural layout from being tried in the SAME round.
                    if (creativePass)for (var d = 0; d < 4; d++)scan.slice(0, 6).forEach(function(root, ri){
                        creativeItems.forEach(function(item){
                            creativeProbes.push({item:item, root:root, d:(d + state.cycles + ri) % 4});
                        });
                    });
                    // Stage a short round-robin probe over independent frontiers; an expensive
                    // first design/root cannot consume the complete compact recovery pass.
                    var probeItems = engines.designShortlist.compactProbeChoices(compactItems, state.cycles);
                    if (tightPark)for (var d = 0; d < 4; d++)scan.slice(0, 6).forEach(function(root, ri){
                        probeItems.forEach(function(item){
                            if (!item.kind.flat || station)probes.push({item:item, root:root, d:(d + state.cycles + ri + (!item.kind.tracked ? engines.growthPolicy.flatDirection(root, state.placementPass, state.layoutSeed):0)) % 4});
                        });
                    });
                    var ordinaryProbes = probes;
                    var terrainItems = Object.keys(terrainCandidates).map(function(t){
                        return terrainCandidates[t];
                    }).sort(engines.buildPriority.compareBuild);
                    // Do not defer critical services/scenario objectives to speculative design.
                    var urgent = available.some(function(it){
                        return it.kind.cat !== 'rollercoaster' && it.priority >= 5;
                    });
                    if (urgent || !station || starter || atmOnly || !scan.length || recoveryFast)terrainItems = [];
                    if (urgent){
                        creativePass = false;
                        ordinaryProbes = [];
                    }
                    if (terrainItems.length > 1){
                        var off = (Math.max(1, state.cycles) - 1) % terrainItems.length;
                        terrainItems = terrainItems.slice(off).concat(terrainItems.slice(0, off));
                    }
                    terrainItems = terrainItems.slice(0, 3);
                    var ambitiousItems = recoveryFast && station ? engines.designShortlist.readyGrowthChoices(available, state.placementPass):!urgent && !starter && !atmOnly && station && state.profile === 2 ? engines.designShortlist.ambitiousProbeChoices(available, state.cycles):[], ambitiousProbes = [];
                    if (ambitiousItems.length)for (var d = 0; d < 4; d++)scan.slice(0, recoveryFast ? 4:6).forEach(function(root, ri){
                        ambitiousItems.forEach(function(item){
                            ambitiousProbes.push({item:item, root:root, d:(d + state.cycles + ri) % 4});
                        });
                    });
                    if (recoveryFast){
                        creativePass = false;
                        selected = compactItems.concat(selected).filter(function(a, i, g){
                            return g.indexOf(a) === i;
                        });
                    }
                    var ambitiousPass = ambitiousProbes.length > 0, firstFeasibleProbe = - 1, comparedDesigns = {};
                    // Each stage has its own wall/game-tick allowance. If no map-led
                    // circuit fits, try a substantial ready layout before any compact fallback.
                    function beginProbes(){
                        probes = ambitiousPass ? ambitiousProbes:creativePass ? creativeProbes:ordinaryProbes;
                        probeAt = 0;
                        probeWork = null;
                        probeSites = null;
                        probeScore = 0;
                        probeStart = date.ticksElapsed;
                        firstFeasibleProbe = best ? 0: - 1;
                        comparedDesigns = {};
                        searchStarted = date.ticksElapsed;
                        state.buildNote = probes.length ? (ambitiousPass ? (recoveryFast ? 'Checking ready ride sites':'Checking extended coaster sites'):creativePass ? 'Checking prebuilt and own coaster sites':'Checking compact sites'):'Searching ride sites in small batches';
                        engines.workScheduler.schedulePlanning(probes.length ? compactSlice:slice);
                    }
                    var terrainStart = date.ticksElapsed, plotAt = 0, plotDirAt = 0, plotAccum = [], plotGroups = [], terrainTasks = [], terrainAt = 0, terrainJob = null, terrainJobStart = 0, terrainResults = null, terrainResultAt = 0, terrainWork = null, terrainSites = null, terrainScoreAt = 0, terrainPassLimit = 360, terrainExamined = 0, atlasTerrain = false;
                    function terrainSlice(){
                        engines.mapSurvey.tileCache = {};
                        engines.rideAccess.connectionCache = taskConnections;
                        try{
                            if (date.ticksElapsed - terrainStart >= terrainPassLimit){
                                endTerrain();
                                return;
                            }
                            if (plotAt < Math.min(atlasTerrain ? 2:6, scan.length)){
                                var root = scan[plotAt], a = engines.mapSurvey.flatPath(engines.mapSurvey.elements(root.x, root.y), true, root.z);
                                if (a)plotAccum = plotAccum.concat(engines.spaceAtlas.terrainStationPlots(root, a, state.cycles + plotAt + 1, (state.cycles + plotAt + 1 + plotDirAt) % 4));
                                if (++plotDirAt === 4){
                                    var ps = engines.spaceAtlas.chooseTerrainPlots(plotAccum);
                                    if (ps.length){
                                        if (atlasTerrain)plotGroups.splice(Math.min(plotGroups.length, plotAt + 1), 0, ps); else plotGroups.push(ps);
                                    }
                                    plotDirAt = 0;
                                    plotAt++;
                                    plotAccum = [];
                                }
                                state.buildNote = 'Surveying terrain stations ' + Math.min(plotAt + 1, scan.length, 6) + '/' + Math.min(6, scan.length) + ' | direction ' + (plotDirAt + 1) + '/4';
                                engines.workScheduler.schedulePlanning(terrainSlice);
                                return;
                            }
                            if (!terrainTasks.length && plotGroups.length){
                                // Interleave distinct districts and coaster types. Try alternate
                                // orientations on a later pass instead of searching one entrance forever.
                                for (var pi = 0; pi < 2; pi++)plotGroups.forEach(function(ps, ri){
                                    if (ps[pi])terrainTasks.push({plot:ps[pi], item:terrainItems[(ri + pi) % terrainItems.length]});
                                });
                                plotGroups = [];
                            }
                            if (terrainAt >= terrainTasks.length || !terrainResults && !terrainJob && terrainExamined >= 5){
                                endTerrain();
                                return;
                            }
                            var task = terrainTasks[terrainAt], plot = task.plot;
                            if (!terrainJob && !terrainResults){
                                terrainJob = engines.terrainDesign.createTerrainDesignJob(task.item.kind, plot, budget, state.cycles + terrainAt);
                                terrainJobStart = date.ticksElapsed;
                                if (!terrainJob){
                                    terrainAt++;
                                    engines.workScheduler.schedulePlanning(terrainSlice);
                                    return;
                                }
                            }
                            if (terrainJob){
                                var terrainBefore = Date.now(), done = terrainJob.advance(26, 3);
                                engines.workScheduler.perf.slices++;
                                engines.workScheduler.perf.phase = 'terrain coaster design';
                                engines.workScheduler.perf.last = Date.now() - terrainBefore;
                                engines.workScheduler.perf.peak = Math.max(engines.workScheduler.perf.peak, engines.workScheduler.perf.last);
                                if (engines.workScheduler.perf.last > 8)engines.workScheduler.perf.over++;
                                state.buildNote = 'Terrain coaster ' + task.item.kind.name + ' | ' + terrainJob.progress();
                                if (!done && date.ticksElapsed - terrainJobStart < 100){
                                    engines.workScheduler.schedulePlanning(terrainSlice);
                                    return;
                                }
                                terrainResults = terrainJob.results();
                                state.trace.push('Terrain route ' + task.item.kind.name + ' at ' + engines.coordinates.key(plot.origin) + ' | ' + terrainJob.progress());
                                terrainJob = null;
                                terrainResultAt = 0;
                                terrainExamined++;
                            }
                            if (terrainResultAt >= terrainResults.length){
                                terrainAt++;
                                terrainResults = null;
                                terrainWork = null;
                                terrainSites = null;
                                terrainScoreAt = 0;
                                engines.workScheduler.schedulePlanning(terrainSlice);
                                return;
                            }
                            var design = terrainResults[terrainResultAt], item = Object.assign({}, task.item, {design:design, score:task.item.score + 25 + Math.min(35, (design.terrainStats.contour || 0) * 3 + (design.terrainStats.cross || 0) * 2) - (design.terrainStats.portals || 0) * 3 - (design.terrainStats.portalRisk || 0) * 12 + engines.courseQuality.coasterCourseQuality(task.item.kind, design).score * .45});
                            var path = engines.mapSurvey.flatPath(engines.mapSurvey.elements(plot.root.x, plot.root.y), true, plot.z);
                            if (!path){
                                terrainResultAt++;
                                engines.workScheduler.schedulePlanning(terrainSlice);
                                return;
                            }
                            engines.designCache.activeDesign = design;
                            if (!terrainWork){
                                terrainWork = engines.workScheduler.startWork();
                                terrainJobStart = date.ticksElapsed;
                            }
                            var result = engines.workScheduler.resumeWork(terrainWork, 'terrain coaster access', function(){
                                if (terrainSites === null)terrainSites = engines.siteSearch.sitesLength(item.kind, plot.anchor || plot.root, plot.d, path, p, plot.root, plot.trunk || [], plot.qlen || 1, plot.entryDir, !plot.trunk, plot);
                                while (terrainScoreAt < terrainSites.length){
                                    engines.workScheduler.workCell('terrain-score:' + terrainScoreAt);
                                    var site = terrainSites[terrainScoreAt];
                                    if (engines.trackGeometry.designFits(design, site.origin, site.dir, plot.z, item.kind) && !engines.verification.accessConflict(site, plot.z))scoreSites(item, path, [site]);
                                    terrainScoreAt++;
                                }
                            });
                            if (result.done || date.ticksElapsed - terrainJobStart >= 24){
                                if (result.done)checkedTypes[item.kind.type] = item.kind;
                                terrainResultAt++;
                                terrainWork = null;
                                terrainSites = null;
                                terrainScoreAt = 0;
                                if (best && terrainResultAt >= terrainResults.length && terrainExamined >= 3){
                                    anchors = Math.max(anchors, terrainExamined);
                                    endTerrain();
                                    return;
                                }
                            }
                            state.buildNote = 'Checking terrain coaster access ' + (terrainResultAt + 1) + '/' + terrainResults.length;
                            engines.workScheduler.schedulePlanning(terrainSlice);
                        }finally{
                            engines.mapSurvey.tileCache = null;
                            engines.rideAccess.connectionCache = {};
                            engines.designCache.activeDesign = null;
                        }
                    }
                    function endTerrain(){
                        terrainJob = null;
                        terrainResults = null;
                        terrainWork = null;
                        terrainSites = null;
                        if (best && best.site.design && best.site.design.terrainCreative){
                            state.trace.unshift('Terrain-led coaster candidate: ' + best.site.design.steps.length + ' pieces | ' + terrainExamined + ' terrain jobs | ' + (best.site.design.terrainStats.underground || 0) + ' covered volumes | compare ready designs before commitment');
                            anchors = Math.max(anchors, terrainExamined);
                            available.push({kind:best.kind, object:best.args.rideObject, design:best.site.design, priority:best.priority, score:best.score});
                            if (ambitiousPass && !atlasTaskAt){
                                beginProbes();
                                return;
                            }
                            engines.workScheduler.schedulePlanning(finishAsync);
                        }
                        else if (best){
                            if (best.kind.cat !== 'rollercoaster' && ambitiousPass){
                                beginProbes();
                                return;
                            }
                            engines.workScheduler.schedulePlanning(finishAsync);
                        }else {
                            state.trace.push('Terrain design: ' + terrainExamined + ' bounded searches, no accessible affordable extended circuit; trying ready larger layouts, then compact alternatives');
                            beginProbes();
                        }
                    }
                    var rescueChoices = flatRescue && station && !urgent ? engines.growthPolicy.flatRecoveryChoices(available, state.placementPass, state.layoutSeed):[], rescueProbes = [], rescueAt = 0, rescueWork = null, rescueSites = null, rescueScore = 0, rescueStart = 0, rescueTaskStart = 0, rescueFirst = - 1, rescueRoots = {}, rescueTypes = {};
                    if (rescueChoices.length){
                        // Probe different roots before exhausting a single district / direction.
                        // Offset type and direction independently for each park, without changing
                        // safety, scenario priorities or entrance/exit rules.
                        var rr = allScan.slice(0, 8);
                        for (var dd = 0; dd < 4; dd++)for (var tii = 0; tii < rescueChoices.length; tii++)rr.forEach(function(r, ri){
                            var it = rescueChoices[(tii + ri) % rescueChoices.length], d = (dd + engines.growthPolicy.flatDirection(r, state.placementPass, state.layoutSeed)) % 4;
                            rescueProbes.push({item:it, root:r, d:d});
                        });
                    }
                    function rescueSlice(){
                        var now = Date.now(), completed = 0;
                        engines.mapSurvey.tileCache = {};
                        engines.rideAccess.connectionCache = taskConnections;
                        try{
                            while (rescueAt < rescueProbes.length && completed < 3 && Date.now() - now < 4){
                                var q = rescueProbes[rescueAt], pa = engines.mapSurvey.flatPath(engines.mapSurvey.elements(q.root.x, q.root.y), true, q.root.z);
                                if (!pa){
                                    rescueAt++;
                                    continue;
                                }
                                engines.designCache.activeDesign = null;
                                if (!rescueWork){
                                    rescueWork = engines.workScheduler.startWork();
                                    rescueTaskStart = date.ticksElapsed;
                                }
                                var r = engines.workScheduler.resumeWork(rescueWork, 'fast flat recovery', function(){
                                    if (rescueSites === null)rescueSites = engines.siteSearch.sites(q.item.kind, q.root, q.d, pa, p, q.root, []);
                                    while (rescueScore < rescueSites.length){
                                        engines.workScheduler.workCell('rescue-score:' + rescueScore);
                                        scoreSites(q.item, pa, [rescueSites[rescueScore]]);
                                        rescueScore++;
                                    }
                                });
                                if (r.done || date.ticksElapsed - rescueTaskStart >= 12){
                                    if (r.done){
                                        compactProbeTests++;
                                        rescueRoots[engines.coordinates.key(q.root) + ':' + q.root.z] = true;
                                        rescueTypes[q.item.kind.type] = true;
                                    }
                                    rescueAt++;
                                    rescueWork = null;
                                    rescueSites = null;
                                    rescueScore = 0;
                                    completed++;
                                }else break;
                                if (best && rescueFirst < 0)rescueFirst = rescueAt;
                                if (best && rescueAt >= rescueFirst + 3 && Object.keys(rescueTypes).length >= Math.min(2, rescueChoices.length))break;
                            }
                            var elapsed = date.ticksElapsed - rescueStart, expired = rescueAt >= rescueProbes.length || elapsed >= 96;
                            if (best && (expired || rescueFirst >= 0 && rescueAt >= rescueFirst + 3 && Object.keys(rescueTypes).length >= Math.min(2, rescueChoices.length))){
                                anchors = Math.max(anchors, Object.keys(rescueRoots).length);
                                best.recoveryPriority = true;
                                state.trace.unshift('Fast flat recovery: feasible ' + best.kind.name + ' | ' + rescueAt + ' probes | ' + elapsed + ' ticks; commit without speculative coaster stages');
                                engines.workScheduler.schedulePlanning(finishAsync);
                                return;
                            }
                            if (expired){
                                state.trace.unshift('Fast flat recovery: no immediately affordable compact placement; try ready coaster access');
                                startReadyOrAtlas();
                                return;
                            }
                            state.buildNote = 'Fast flat recovery ' + (rescueAt + 1) + '/' + rescueProbes.length + ' | ' + validSites + ' viable | ' + elapsed + '/96 ticks';
                            engines.workScheduler.schedulePlanning(rescueSlice);
                        }finally{
                            engines.mapSurvey.tileCache = null;
                            engines.rideAccess.connectionCache = {};
                            engines.designCache.activeDesign = null;
                        }
                    }
                    function compactSlice(){
                        var started = Date.now(), finished = 0;
                        engines.mapSurvey.tileCache = {};
                        engines.rideAccess.connectionCache = taskConnections;
                        try{
                            while (probeAt < probes.length && finished < 3 && Date.now() - started < 4){
                                var q = probes[probeAt];
                                if (q.item.design)comparedDesigns[q.item.design.signature] = true;
                                var a = engines.mapSurvey.flatPath(engines.mapSurvey.elements(q.root.x, q.root.y), true, q.root.z);
                                if (!a){
                                    probeAt++;
                                    continue;
                                }
                                engines.designCache.activeDesign = q.item.design || null;
                                if (!probeWork){
                                    probeWork = engines.workScheduler.startWork();
                                    probeTaskStart = date.ticksElapsed;
                                }
                                var result = engines.workScheduler.resumeWork(probeWork, 'compact access/footprint', function(){
                                    if (probeSites === null){
                                        probeSites = engines.siteSearch.sites(q.item.kind, q.root, q.d, a, p, q.root, []);
                                        if (recoveryFast && ambitiousPass && !probeSites.length && q.item.kind.tracked)probeSites = engines.siteSearch.sites(q.item.kind, q.root, q.d, a, p, q.root, []);
                                    }
                                    while (probeScore < probeSites.length){
                                        engines.workScheduler.workCell('compact-score:' + probeScore);
                                        scoreSites(q.item, a, [probeSites[probeScore]]);
                                        probeScore++;
                                    }
                                });
                                if (result.done || date.ticksElapsed - probeTaskStart >= (ambitiousPass ? 18:creativePass ? 12:24)){
                                    if (result.done){
                                        compactProbeTests++;
                                        probeRoots[engines.coordinates.key(q.root) + ':' + q.root.z] = true;
                                    }
                                    probeAt++;
                                    probeWork = null;
                                    probeSites = null;
                                    probeScore = 0;
                                    finished++;
                                }else break;
                                if (best && firstFeasibleProbe < 0)firstFeasibleProbe = probeAt;
                                if (best && !(ambitiousPass || creativePass))break;
                                if (best && (ambitiousPass || creativePass) && probeAt >= firstFeasibleProbe + 4 && Object.keys(comparedDesigns).length >= Math.min(2, ambitiousPass ? ambitiousItems.length:creativeItems.length))break;
                            }
                            var expired = probeAt >= probes.length || date.ticksElapsed - probeStart >= (ambitiousPass ? 160:creativePass ? 220:120);
                            if (best && (!(ambitiousPass || creativePass) || expired || probeAt >= firstFeasibleProbe + 4 && Object.keys(comparedDesigns).length >= Math.min(2, ambitiousPass ? ambitiousItems.length:creativeItems.length))){
                                anchors = Math.max(anchors, Object.keys(probeRoots).length);
                                state.trace.unshift((ambitiousPass ? (recoveryFast ? 'Ready ride placement: ':'Extended coaster placement: '):creativePass ? 'Creative track recovery: ':'Compact placement: ') + 'feasible ' + best.kind.name + ' | ' + (best.site.design && best.site.design.library ? 'prebuilt':'procedural/flat') + ' | ' + (probeAt + 1) + '/' + probes.length + ' probes');
                                engines.workScheduler.schedulePlanning(finishAsync);
                                return;
                            }
                            if (probeAt >= probes.length || date.ticksElapsed - probeStart >= (ambitiousPass ? 160:creativePass ? 220:120)){
                                state.trace.push((ambitiousPass ? (recoveryFast ? 'Ready ride placement: ':'Extended coaster placement: '):creativePass ? 'Creative track recovery: ':'Compact placement: ') + probeAt + '/' + probes.length + ' probes; ' + (creativePass ? 'then compact/regular placement':'regular search continues'));
                                if (ambitiousPass){
                                    ambitiousPass = false;
                                    beginProbes();
                                    return;
                                }
                                if (creativePass){
                                    creativePass = false;
                                    probes = ordinaryProbes;
                                    probeAt = 0;
                                    probeWork = null;
                                    probeSites = null;
                                    probeScore = 0;
                                    probeStart = date.ticksElapsed;
                                    if (probes.length){
                                        engines.workScheduler.schedulePlanning(compactSlice);
                                        return;
                                    }
                                }
                                searchStarted = date.ticksElapsed;
                                engines.workScheduler.schedulePlanning(slice);
                                return;
                            }
                            state.buildNote = (ambitiousPass ? (recoveryFast ? 'Ready ride sites ':'Extended coaster sites '):creativePass ? 'Creative track sites ':'Compact sites ') + (probeAt + 1) + '/' + probes.length + (creativePass ? ' | ' + (probes[probeAt].item.design.library ? 'prebuilt':'own design'):'');
                            engines.workScheduler.schedulePlanning(compactSlice);
                        }finally{
                            engines.mapSurvey.tileCache = null;
                            engines.rideAccess.connectionCache = {};
                            engines.designCache.activeDesign = null;
                        }
                    }
                    function slice(){
                        var started = Date.now(), completedTasks = 0;
                        engines.mapSurvey.tileCache = {};
                        engines.rideAccess.connectionCache = taskConnections;
                        try{
                            while (ai < scan.length){
                                if (!root){
                                    root = scan[ai];
                                    a = engines.mapSurvey.flatPath(engines.mapSurvey.elements(root.x, root.y), true, root.z);
                                    if (!a){
                                        root = null;
                                        ai++;
                                        continue;
                                    }
                                    anchors++;
                                }
                                if (ji >= selected.length){
                                    root = null;
                                    ai++;
                                    ji = ti = 0;
                                    tasks = [];
                                    taskConnections = {};
                                    engines.rideAccess.connectionCache = taskConnections;
                                    continue;
                                }
                                var item = selected[ji];
                                if (item.kind.flat && !station){
                                    ji++;
                                    continue;
                                }
                                engines.designCache.activeDesign = item.design || null;
                                if (!tasks.length){
                                    tasks = engines.siteSearch.siteTasks(root, a, p, centres.length > 0, true);
                                    ti = 0;
                                }
                                if (ti >= tasks.length){
                                    checkedTypes[item.kind.type] = item.kind;
                                    ji++;
                                    ti = 0;
                                    tasks = [];
                                    continue;
                                }
                                var task = tasks[ti];
                                if (!work){
                                    work = engines.workScheduler.startWork();
                                    taskStarted = date.ticksElapsed;
                                }
                                var result = engines.workScheduler.resumeWork(work, 'site/track/path', function(){
                                    if (ss === null)ss = engines.siteSearch.sites(item.kind, task.anchor, task.d, a, p, root, task.trunk);
                                    while (scoreAt < ss.length){
                                        engines.workScheduler.workCell('score:' + scoreAt);
                                        scoreSites(item, a, [ss[scoreAt]]);
                                        scoreAt++;
                                    }
                                });
                                if (result.done){
                                    work = null;
                                    ss = null;
                                    scoreAt = 0;
                                    ti++;
                                    completedTasks++;
                                    if (ti >= tasks.length)checkedTypes[item.kind.type] = item.kind;
                                }
                                else if (date.ticksElapsed - taskStarted >= taskBudget){
                                    // Abandon this unfinished search ONLY, not the ride or
                                    // the layout. No construction has executed yet.
                                    state.trace.push('Site search time slice exhausted: ' + item.kind.name + ' at ' + engines.coordinates.key(root) + '; trying next candidate');
                                    work = null;
                                    ss = null;
                                    scoreAt = 0;
                                    ji++;
                                    ti = 0;
                                    tasks = [];
                                    taskConnections = {};
                                    engines.rideAccess.connectionCache = taskConnections;
                                }
                                if (!result.done || completedTasks >= 3 || Date.now() - started >= 4)break;
                            }
                            // A workable candidate needn't wait for an exhaustive scan of every
                            // remaining candidate. Continue ranking briefly, then use the best native-validated plan.
                            var elapsed = date.ticksElapsed - searchStarted, window = [48, 24, 12][state.profile];
                            var limit = earlyReadyPass ? Math.min(128, missBudget):missBudget;
                            if (ai >= scan.length || best && (starter || elapsed >= window) || elapsed >= limit){
                                if (earlyReadyPass){
                                    earlyReadyPass = false;
                                    if (best&&(!terrainItems.length||!engines.coasterStrategy.needsCustomComparison(best.kind,best.site.design))){
                                        best.recoveryPriority = true;
                                        state.trace.unshift('Ready coaster direct access: feasible ' + best.kind.name + ' | ' + elapsed + ' ticks before atlas / terrain / land planning');
                                        engines.workScheduler.schedulePlanning(finishAsync);
                                        return;
                                    }
                                    state.trace.unshift(best?'Ready prebuilt candidate retained; compare bounded custom terrain alternatives before committing':'Ready coaster direct access: no immediately legal site after ' + elapsed + ' ticks; resume district / terrain planning');
                                    // A partially yielded regular probe must not be resumed with a stale
                                    // active design, or re-consume the same time allowance in this pass.
                                    if (work){
                                        work = null;
                                        ss = null;
                                        scoreAt = 0;
                                        ti++;
                                    }
                                    taskConnections = {};
                                    startAtlasOrTerrain();
                                    return;
                                }
                                if (!best && ai < scan.length)state.trace.push('Bounded site search: rotate after ' + elapsed + ' ticks (unfinished work deferred)');
                                engines.workScheduler.schedulePlanning(finishAsync);
                                return;
                            }
                            state.buildNote = (earlyReadyPass ? 'Ready coaster direct access ':'Sites ') + (ai + 1) + '/' + scan.length + ' | candidate ' + (ji + 1) + '/' + selected.length + ' | ' + validSites + ' viable | ' + elapsed + '/' + limit + ' ticks';
                            engines.workScheduler.schedulePlanning(slice);
                        }finally{
                            engines.mapSurvey.tileCache = null;
                            engines.rideAccess.connectionCache = {};
                            engines.designCache.activeDesign = null;
                        }
                    }
                    var fallbackWork = null, fallbackStage = 0, fallbackSteps = null, fallbackStarted = 0;
                    function finishAsync(){
                        engines.mapSurvey.tileCache = {};
                        try{
                            if(!fallbackSteps){
                                finishScan(true);
                                fallbackSteps=[];
                                if(!atmOnly){
                                    var landItems=available.concat(Object.keys(terrainCandidates).map(function(t){return terrainCandidates[t];}));
                                    if(engines.acquisitionAvailability.allowed()&&engines.investmentDecision.canExplore(landItems,cashBudget))engines.landSearchState.enqueue(landItems,allScan,p,cashBudget,s,true);
                                    var acquired=engines.landSearchState.readyPlan(s,cashBudget),
                                        connectedRide=engines.networkExpansion.readyPlan(s,cashBudget,false);
                                    if(acquired&&!acquired.project&&!engines.districtAcquisition.approved(acquired,s)){engines.landSearchState.resetSearch();state.trace.unshift('Unassigned land proposal discarded; reserve attraction first');acquired=null;}
                                    // Compare complete proposals on a common utility/cost basis.
                                    var alternatives=[best,connectedRide,acquired];
                                    [connectedRide,acquired].forEach(function(v){if(v&&v.landPurchase){var local=engines.investmentDecision.ownedAlternative(v,cashBudget,s);if(local&&local.construction)alternatives.push(local);}});
                                    best=engines.investmentDecision.choose(alternatives,cashBudget,s,true)||best;
                                    // A terrain search can still compete with land or remote access;
                                    // a ready direct construction should not wait on speculative work.
                                    if(state.terrainWork&&!best&&available.length)fallbackSteps.push('terrain');
                                }
                            }
                            if (fallbackStage < fallbackSteps.length){
                                var stage = fallbackSteps[fallbackStage], growthItems = available;
                                if (!fallbackWork){
                                    fallbackWork = stage === 'growth' ? engines.corridorState.corridorWork(growthItems):engines.workScheduler.startWork();
                                    fallbackStarted = date.ticksElapsed;
                                }
                                var traceBefore = state.trace.slice();
                                var result = engines.workScheduler.resumeWork(fallbackWork, stage === 'terrain' ? 'terrain planning':stage === 'growth' ? 'district corridor search':'expansion search', function(){
                                    return stage === 'terrain' ? engines.preparationPlanner.preparationPlan(tightPark && compactItems.length ? compactItems:starter ? available.slice(0, 2):engines.libraryJobs.mobileLibrary() ? available.slice(0, 1):available, tightPark ? allScan.slice(0, 3):starter ? allScan.slice(0, 2):engines.libraryJobs.mobileLibrary() ? allScan.slice(0, 1):allScan, p, cashBudget):engines.networkExpansion.readyPlan(s,cashBudget,false);
                                });
                                if (!result.done){
                                    state.trace = traceBefore;
                                    var age = date.ticksElapsed - fallbackStarted, limit = stage === 'growth' ? Math.min(360, missBudget):stage === 'expansion' ? Math.min(180, missBudget * 2):tightPark ? Math.min(stage === 'terrain' ? 240:360, missBudget * 2):missBudget * 2;
                                    if (recoveryFast)limit = Math.min(limit, stage === 'growth' ? 160:120);
                                    if (age < limit){
                                        state.buildNote = (stage === 'terrain' ? 'Checking terrain preparation':stage === 'growth' ? 'Searching land & water districts':'Searching expansion corridors') + ' | ' + age + '/' + limit + ' ticks';
                                        engines.workScheduler.schedulePlanning(finishAsync);
                                        return;
                                    }
                                    state.trace.push('Bounded ' + stage + ' search: ' + (stage === 'growth' ? 'checkpoint retained for next expansion round':'deferred') + ' after ' + age + ' ticks');
                                    if (stage === 'growth')state.trace.push('Growth: ' + engines.corridorState.growthNote);
                                }
                                if(result.done&&result.value)best=engines.investmentDecision.choose([best,result.value],cashBudget,s,true)||best;
                                if (stage === 'growth' && result.done)engines.corridorState.corridorPending = null;
                                fallbackStage++;
                                fallbackWork = null;
                                if (fallbackStage < fallbackSteps.length){
                                    engines.workScheduler.schedulePlanning(finishAsync);
                                    return;
                                }
                            }
                            var finalPlan = completeScan();
                            state.busy = false;
                            state.lastTick = date.ticksElapsed;
                            onPlan(finalPlan);
                        }finally{
                            engines.mapSurvey.tileCache = null;
                            engines.rideAccess.connectionCache = {};
                            engines.designCache.activeDesign = null;
                        }
                    }
                    function beginTerrain(){
                        terrainStart = date.ticksElapsed;
                        if(best&&best.construction&&best.kind.cat==='rollercoaster'){engines.workScheduler.schedulePlanning(finishAsync);return;}
                        if (terrainItems.length){
                            atlasTerrain = !!plotGroups.length;
                            state.buildNote = 'Surveying terrain for new coaster';
                            engines.workScheduler.schedulePlanning(terrainSlice);
                        }
                        else if (best && (best.kind.cat === 'rollercoaster' || !ambitiousPass && !creativePass))engines.workScheduler.schedulePlanning(finishAsync); else beginProbes();
                    }
                    // Start with independently surveyed districts, not the most recent
                    // entrance path. Compare known ready designs on real access before
                    // spending a long pass on new track generation.
                    var districts = !urgent && !starter && !atmOnly && station && (state.profile === 2 || coasterFocus) ? engines.spaceAtlas.atlasDistricts(allScan, state.placementPass || state.cycles):[],
                    pads = [], atlasAt = 0, atlasDir = 0, atlasWork = null, atlasAccesses = [], atlasGroups = {}, atlasStart = date.ticksElapsed, atlasChecks = 0, atlasRejects = 0,
                    ready = engines.designShortlist.readyCoasterChoices(available,state.placementPass,state.coasterSearchRounds>0).concat(engines.designShortlist.readyGrowthChoices(available,state.placementPass).filter(function(it){
                        return it.kind.flat&&it.kind.cat!=='rollercoaster';
                    })),
                    atlasTaskAt = 0, atlasTasks = [], atlasTaskWork = null, atlasTaskStart = 0, atlasSites = null, atlasScore = 0, atlasFirst = - 1, atlasCompared = {}, atlasReadySlices=0,atlasTaskSlices=0;
                    // Interleave distinct districts before trying another pad in one.
                    if (districts.length){
                        var reused = {}, cached = Object.keys(engines.spaceAtlas.spaceAtlas.access).map(function(k){
                            return engines.spaceAtlas.spaceAtlas.access[k];
                        }).sort(function(a, b){
                            return a.last - b.last;
                        });
                        // Retry a couple of previous access solutions without resurveying.
                        // Live validation in atlasAccess rejects any changed path or land.
                        cached.forEach(function(a){
                            if (pads.length < 2 && !reused[a.district]){
                                reused[a.district] = true;
                                pads.push({origin:a.origin, root:a.root, z:a.z, district:a.district, preferredDir:a.entryDir});
                            }
                        });
                        for (var pi = 0; pi < 3; pi++)districts.forEach(function(d){
                            if (d.choices[pi])pads.push(d.choices[pi]);
                        });
                    }
                    function atlasPrepare(){
                        engines.mapSurvey.tileCache = {};
                        engines.rideAccess.connectionCache = taskConnections;
                        try{
                            if (atlasAt >= pads.length || atlasChecks >= (coasterFocus ? 36 : 24) || atlasAccesses.length >= (coasterFocus ? 8 : 6) || date.ticksElapsed - atlasStart >= (coasterFocus ? 96 : 64)){
                                state.trace.unshift('Space-first atlas: ' + engines.spaceAtlas.spaceAtlas.surveyed + ' background tile visits | ' + engines.spaceAtlas.spaceAtlas.passes + ' full sweeps | ' + engines.spaceAtlas.spaceAtlas.order.length + ' owned/right sectors | ' + districts.length + ' districts sampled | ' + atlasAccesses.length + ' access corridors | ' + atlasRejects + ' rejected pads/directions');
                                plotGroups = Object.keys(atlasGroups).map(function(id){
                                    return atlasGroups[id].sort(function(a, b){
                                        return b.room - a.room;
                                    }).slice(0, 2);
                                });
                                // Known prebuilt and own geometry first, rotating types
                                // across districts rather than exhausting one design.
                                for (var i = 0; i < ready.length; i++)for (var j = 0; j < atlasAccesses.length; j++){
                                    var item = ready[(i + j) % ready.length];
                                    atlasTasks.push({access:atlasAccesses[j], item:item});
                                }
                                atlasStart = date.ticksElapsed;
                                if (atlasTasks.length)engines.workScheduler.schedulePlanning(atlasReady); else beginTerrain();
                                return;
                            }
                            var pad = pads[atlasAt], ed = atlasDir === 1 && pad.alternateDir !== undefined ? pad.alternateDir:(atlasDir + (pad.preferredDir === undefined ? state.cycles:pad.preferredDir)) % 4;
                            if (!atlasWork)atlasWork = engines.workScheduler.startWork();
                            var result = engines.workScheduler.resumeWork(atlasWork, 'space atlas access', function(){
                                return engines.spaceAtlas.atlasAccess(pad, p, ed);
                            });
                            if (result.done){
                                atlasChecks++;
                                atlasWork = null;
                                if (result.value){
                                    var access = result.value, plots = engines.spaceAtlas.atlasTerrainPlots(access);
                                    atlasAccesses.push(access);
                                    if (plots.length){
                                        (atlasGroups[pad.district] || (atlasGroups[pad.district] = [])).push.apply(atlasGroups[pad.district], plots);
                                        var sp=plots[0].space;
                                        if(sp)state.trace.push('XYZ station '+engines.coordinates.key(plots[0].origin)+' Z '+plots[0].z+' | sampled level '+sp.level+', raised '+sp.raised+', sunken '+sp.sunken+', water '+sp.water+', separated crossing '+sp.crossing+', blocked '+sp.blocked+' (hints, not validated route)');
                                    }
                                    atlasAt++;
                                    atlasDir = 0;
                                }else {
                                    atlasRejects++;
                                    if (++atlasDir >= 2){
                                        atlasDir = 0;
                                        atlasAt++;
                                    }
                                }
                            }
                            state.buildNote = 'Space-first districts ' + (atlasAt + 1) + '/' + pads.length + ' | ' + atlasAccesses.length + ' corridors | ' + atlasRejects + ' blocked';
                            engines.workScheduler.schedulePlanning(atlasPrepare);
                        }finally{
                            engines.mapSurvey.tileCache = null;
                            engines.rideAccess.connectionCache = {};
                        }
                    }
                    function atlasReady(){
                        engines.mapSurvey.tileCache = {};
                        engines.rideAccess.connectionCache = taskConnections;
                        try{
                            if (atlasTaskAt >= atlasTasks.length || atlasReadySlices>=240 || best&&best.construction&&best.site.design&&!best.site.design.library || atlasFirst >= 0 && atlasTaskAt >= atlasFirst + 1){
                                state.trace.unshift('Space-first ready rides: ' + atlasTaskAt + '/' + atlasTasks.length + ' probes | ' + Object.keys(atlasCompared).join('/') + ' sources | ' + validSites + ' viable | ' + (best ? best.kind.name:'no affordable accessible geometry'));
                                if (best){
                                    anchors = Math.max(anchors, atlasAccesses.length);
                                    if (best.kind.cat === 'rollercoaster'){
                                        engines.workScheduler.schedulePlanning(finishAsync);
                                        return;
                                    }
                                }
                                beginTerrain();
                                return;
                            }
                            var task = atlasTasks[atlasTaskAt], ac = task.access, item = task.item, a = engines.pathGeometry.normal(ac.root, ac.z);
                            if (!a){
                                atlasTaskAt++;
                                engines.workScheduler.schedulePlanning(atlasReady);
                                return;
                            }
                            engines.designCache.activeDesign = item.design || null;
                            if (item.design)atlasCompared[item.design.library ? 'prebuilt':'own'] = true;
                            if (!atlasTaskWork){
                                atlasTaskWork = engines.workScheduler.startWork();
                                atlasTaskStart = date.ticksElapsed;
                                atlasTaskSlices=0;
                            }
                            atlasReadySlices++;atlasTaskSlices++;
                            var result = engines.workScheduler.resumeWork(atlasTaskWork, 'space atlas footprint/access', function(){
                                if (atlasSites === null)atlasSites = engines.siteSearch.sitesLength(item.kind, ac.anchor, ac.d, a, p, ac.root, ac.trunk, ac.qlen||1, ac.entryDir, false,null,true);
                                while (atlasScore < atlasSites.length){
                                    engines.workScheduler.workCell('atlas-score:' + atlasScore);
                                    scoreSites(item, a, [atlasSites[atlasScore]]);
                                    atlasScore++;
                                }
                            });
                            if (result.done || atlasTaskSlices>=Math.min(160,Math.max(48,item.design?Math.ceil(item.design.steps.length*.75)+36:48))){
                                if (result.done){
                                    checkedTypes[item.kind.type] = item.kind;
                                    if (!atlasSites || !atlasSites.length)state.trace.push('Atlas ' + ac.district + ' ' + item.kind.name + ' at ' + engines.coordinates.key(ac.origin) + ': no legal footprint / exit connection');
                                }else state.trace.push('Atlas ' + ac.district + ' ' + item.kind.name + ': bounded footprint query deferred');
                                atlasTaskAt++;
                                atlasTaskWork = null;
                                atlasSites = null;
                                atlasScore = 0;
                            }
                            if (best && atlasFirst < 0 && best.kind.cat === 'rollercoaster')atlasFirst = atlasTaskAt;
                            state.buildNote = 'Space-first rides ' + (atlasTaskAt + 1) + '/' + atlasTasks.length + ' | ' + validSites + ' viable';
                            engines.workScheduler.schedulePlanning(atlasReady);
                        }finally{
                            engines.designCache.activeDesign = null;
                            engines.mapSurvey.tileCache = null;
                            engines.rideAccess.connectionCache = {};
                        }
                    }
                    var normalSelected = selected;
                    function startReadyOrAtlas(){
                        if (!earlyReadyTried && recoveryFast && !urgent && station && scan.length){
                            var candidates = selected.filter(function(it){
                                return it.kind.cat === 'rollercoaster' && it.design;
                            });
                            if (candidates.length){
                                earlyReadyTried = true;
                                earlyReadyPass = true;
                                selected = candidates;
                                searchStarted = date.ticksElapsed;
                                state.buildNote = 'Ready coaster direct access';
                                engines.workScheduler.schedulePlanning(slice);
                                return;
                            }
                        }
                        startAtlasOrTerrain();
                    }
                    function startAtlasOrTerrain(){
                        if (earlyReadyTried && selected !== normalSelected){
                            selected = normalSelected;
                            ai = ji = ti = 0;
                            root = null;
                            tasks = [];
                            work = null;
                            ss = null;
                            scoreAt = 0;
                            taskConnections = {};
                        }
                        atlasStart = date.ticksElapsed;
                        if (pads.length){
                            state.buildNote = 'Space-first district survey';
                            engines.workScheduler.schedulePlanning(atlasPrepare);
                        }else beginTerrain();
                    }
                    var readyLanes=[],readySlices=0,readyCursor=0,readySource={},readyFinishedAt=-1,readyTests=0;
                    function readyDirect(){
                        engines.mapSurvey.tileCache={};engines.rideAccess.connectionCache=taskConnections;
                        try{
                            var active=readyLanes.filter(function(l){return !l.done;});
                            var found=best&&best.construction&&best.kind.cat==='rollercoaster';
                            var customPending=readyLanes.some(function(l){return !l.item.design.library&&!readySource.own&&!l.done;}),
                                importPending=readyLanes.some(function(l){return l.item.design.library&&!readySource.prebuilt&&!l.done;});
                            if(found&&readyFinishedAt<0)readyFinishedAt=readySlices;
                            if(found&&(!best.site.design.library||!customPending&&!importPending||readySlices-readyFinishedAt>=12||readySlices>=320)||!active.length||readySlices>=320){
                                state.trace.unshift('READY COASTER PASS: '+readyTests+' completed footprint/access probes | own '+(readySource.own||0)+' | prebuilt '+(readySource.prebuilt||0)+' | '+readySlices+' work slices | '+(found?'selected '+best.kind.name+' / '+(best.site.design.library?'prebuilt':'custom'):'no legal ready site; try atlas/terrain'));
                                if(found){
                                    best.recoveryPriority=true;
                                    anchors=Math.max(anchors,1);
                                    engines.workScheduler.schedulePlanning(finishAsync);
                                }else startAtlasOrTerrain();
                                return;
                            }
                            var l=active[Math.floor(readyCursor++/4)%active.length],item=l.item,source=item.design.library?'prebuilt':'own';
                            if(!l.task){
                                // Rotate roots and direction; every lane first tries a path
                                // facing open land, then a different existing frontier.
                                if(l.at>=l.probes.length){l.done=true;engines.workScheduler.schedulePlanning(readyDirect);return;}
                                l.task=l.probes[l.at];l.work=engines.workScheduler.startWork();l.slices=0;l.sites=null;l.score=0;
                            }
                            var q=l.task,a=engines.pathGeometry.normal(q.root,q.root.z);
                            if(!a){l.at++;l.task=null;engines.workScheduler.schedulePlanning(readyDirect);return;}
                            engines.designCache.activeDesign=item.design;
                            var wanted=Math.max(1,Math.min(p.cap-q.task.trunk.length-1,engines.rideAccess.queueTarget(item.kind,s.guests)));
                            var qlen=q.short?Math.min(wanted,3):wanted;
                            readySlices++;l.slices++;
                            var result=engines.workScheduler.resumeWork(l.work,'ready '+source+' footprint/access',function(){
                                if(l.sites===null)l.sites=engines.siteSearch.sitesLength(item.kind,q.task.anchor,q.task.d,a,p,q.root,q.task.trunk,qlen,q.task.d,!!q.short,null,true);
                                while(l.score<l.sites.length){
                                    engines.workScheduler.workCell('ready-score:'+l.score);
                                    scoreSites(item,a,[l.sites[l.score]]);l.score++;
                                }
                            });
                            var max=Math.min(192,Math.max(48,Math.ceil(item.design.steps.length*.9)+40));
                            if(result.done||l.slices>=max){
                                if(result.done){
                                    readyTests++;readySource[source]=(readySource[source]||0)+1;checkedTypes[item.kind.type]=item.kind;
                                    if(!l.sites||!l.sites.length)state.trace.push('Ready '+source+' '+(item.design.libraryName||item.design.signature)+' at '+engines.coordinates.key(q.task.anchor)+': footprint/access rejected');
                                }else state.trace.push('Ready '+source+' '+(item.design.libraryName||item.design.signature)+': deferred after '+l.slices+' actual slices (not a geometry rejection)');
                                l.at++;l.task=null;
                                if(l.at>=l.probes.length)l.done=true;
                            }
                            state.buildNote='Ready coasters | '+source+' '+item.kind.name+' | '+readyTests+' checked | '+validSites+' viable';
                            engines.workScheduler.schedulePlanning(readyDirect);
                        }finally{
                            engines.mapSurvey.tileCache=null;engines.rideAccess.connectionCache={};engines.designCache.activeDesign=null;
                        }
                    }
                    function startDedicatedReady(){
                        if(urgent||starter||atmOnly||!station||!scan.length||!coasterFocus)return false;
                        var choices=engines.designShortlist.readyCoasterChoices(available,state.placementPass,state.coasterSearchRounds>0).slice(0,8);
                        if(!choices.length)return false;
                        var roots=allScan.slice(0,6);
                        if(!roots.length)roots=scan.slice(0,4);
                        var sets=[];
                        roots.forEach(function(root){
                            var a=engines.pathGeometry.normal(root,root.z);
                            if(!a)return;
                            var ts=engines.siteSearch.siteTasks(root,a,p,true,true),direct=ts.slice(0,4),extension=ts.slice(4).sort(function(a,b){return b.trunk.length-a.trunk.length;});
                            var spread=[],dirs={};
                            extension.forEach(function(t){var d=t.trunk.length?t.trunk[0].d:t.d;if(!dirs[d]){dirs[d]=true;spread.push(t);}});
                            var rotated=direct.slice(state.cycles%4).concat(direct.slice(0,state.cycles%4));
                            sets.push({root:root,tasks:state.noSiteRounds%2===0?rotated.concat(spread):spread.concat(rotated)});
                        });
                        if(!sets.length)return false;
                        choices.forEach(function(item,i){
                            var probes=[];
                            for(var pass=0;pass<12;pass++){
                                var set=sets[(pass+Math.floor(i/2))%sets.length];
                                if(!set.tasks.length)continue;
                                var task=set.tasks[(Math.floor(pass/sets.length)+pass+Math.floor(i/2))%set.tasks.length];
                                probes.push({root:set.root,task:task,short:pass>=4});
                            }
                            if(probes.length)readyLanes.push({item:item,probes:probes,at:0,done:false,task:null});
                        });
                        if(!readyLanes.length)return false;
                        state.trace.unshift('Ready coaster execution before speculative terrain: '+readyLanes.filter(function(l){return l.item.design.library;}).length+' prebuilt / '+readyLanes.filter(function(l){return !l.item.design.library;}).length+' own lanes');
                        engines.workScheduler.schedulePlanning(readyDirect);
                        return true;
                    }
                    function beginUsualSearch(){
                        if (!rescueProbes.length && startDedicatedReady())return;
                        if (rescueProbes.length){
                            rescueStart = date.ticksElapsed;
                            state.buildNote = 'Quick affordable flat placement';
                            engines.workScheduler.schedulePlanning(rescueSlice);
                        }else startReadyOrAtlas();
                    }
                    var landIntent=available.concat(Object.keys(terrainCandidates).map(function(t){return terrainCandidates[t];}));
                    if(!atmOnly&&allScan.length&&engines.investmentDecision.canExplore(landIntent,cashBudget)){
                        if(engines.landSearchState.enqueue(landIntent,allScan,p,cashBudget,s,true))
                            state.trace.unshift('Land background scheduled independently of ride search');
                    }
                    // No land-search continuation ever occupies the ride-planning slot.
                    beginUsualSearch();
                    return engines.workScheduler.PLAN_PENDING;
                }
                function finishScan(deferFallback){
                    if (!best && (anchors && Object.keys(checkedTypes).length > 0 || compactProbeTests >= 4))state.spaceMisses++;
                    if (!best && !state.dry)Object.keys(checkedTypes).forEach(function(t){
                        if (!bestByType[t])engines.rideDemand.noteAlternative(checkedTypes[t], s, budget, rides);
                    });
                    Object.keys(bestByType).forEach(function(t){
                        delete state.alternativeChecks[t];
                    });
                    state.trace.unshift('Site scan: ' + n + ' tiles; ' + anchors + '/' + allAnchors + ' anchors; ' + scanTypes.length + '/' + types.length + ' eligible types scanned; ' + validSites + ' viable; ' + blockedSites + ' blocked');
                    available.forEach(function(a){
                        var b = bestByType[a.kind.type];
                        state.trace.push(a.kind.name + (b ? ': best site ' + b.x + ',' + b.y + ' score ' + b.score + ' (' + b.paths + ' paths; spread ' + b.spread + '; frontier ' + b.frontier + ')':': no valid site in this scan'));
                    });
                    if (best && best.finance)state.trace.unshift('Project funding: est ' + engines.config.money(best.finance.estimate) + ' | estimated loan ' + engines.config.money(best.finance.expected) + ' | loan ceiling ' + engines.config.money(best.finance.loanLimit) + ' | keep 1,000 + R&D');
                    if (best && best.construction)state.trace.unshift('Station / access Z ' + best.z + ' (' + engines.buildVolume.heightClass(best.site.origin, best.z) + ')');
                    if (best && best.site && best.site.reusedExit)state.trace.unshift('Compact access: existing connected exit pad reused; no extra exit path');
                    if (best && best.kind.flat){
                        var qn = best.site.paths.filter(function(s){
                            return s.queue;
                        }).length;
                        state.trace.push('Queue: ' + qn + ' tiles; target ' + engines.rideAccess.queueTarget(best.kind, s.guests) + ' (type, guests, style and space)');
                    }
                    if(best&&best.sourceContext){var sc=best.sourceContext;state.trace.unshift('Design strategy: '+sc.source+' | local room '+sc.room+'/'+sc.sampled+' | constrained '+sc.pressure+' | relief '+sc.relief+' | scenario restrictions '+!!sc.restricted+' | source score '+sc.score+' | '+(sc.engineering||'')+' | '+engines.coasterEngineering.summary(best.kind.type));}
                    if(best&&best.xyzUsage){var u=best.xyzUsage;state.trace.unshift('Chosen XYZ track sample: '+u.sampled+' volumes | level '+u.level+' raised '+u.raised+' sunken '+u.sunken+' water '+u.water+' crossovers '+u.crossing+' | native actions still required');}
                    if (best && best.kind.tracked){
                        var obj = engines.rideAccess.sceneryObject(), room = budget - engines.constructionCosts.estimate(best.kind, best.site.design, best.site, best.z) - best.site.paths.length * 120;
                        if (best.kind.advanced){
                            var metrics = best.site.design.metrics || engines.courseQuality.designMetrics(best.site.design);
                            state.trace.unshift('Chosen design: ' + engines.layoutOriginality.creativityText(metrics, engines.layoutOriginality.originality(best.kind.type, best.site.design, metrics)));
                            state.trace.unshift('Geometry budget: ' + engines.config.money(engines.constructionCosts.estimate(best.kind, best.site.design, best.site, best.z)) + ' + access | learned price cells ' + Object.keys(state.trackCostQuotes).length + ' | native quotes before execution');
                            if (best.site.design.terrainCreative){
                                var ts = best.site.design.terrainStats;
                                state.trace.unshift('Terrain-aware route: ' + ts.water + ' water volumes, ' + ts.land + ' dry volumes, ' + ts.near + ' near surface, ' + ts.contour + ' contour matches, ' + ts.cross + ' shared at separate height');
                            }
                            if (best.site.design.physics)state.trace.unshift('Energy check: drop ' + best.site.design.physics.drop.toFixed(1) + 'm | inversion crest margin ' + (best.site.design.physics.margin === null ? 'n/a':best.site.design.physics.margin.toFixed(1) + 'm head'));
                        }
                        best.decor = ((!tightPark || state.sceneryMode === 2) && state.sceneryMode !== 1 && obj && (state.sceneryMode === 2 || room >= 3000)) ? obj:null;
                        state.trace.push((best.site.design.library ? 'Prebuilt ':'Procedural ') + best.site.design.signature + ': ' + best.site.design.steps.length + ' segments; height offset ' + best.site.design.height + '; hill ' + best.site.design.hill + '; ' + (best.site.design.free ? 'free-form; inversions ' + best.site.design.inversions + '; ':best.site.design.special ? 'inversions ' + best.site.design.inversions + '; ':best.site.design.form ? 'mixed turns; ':'rectangular; ') + (best.site.design.free ? 'free search ' + best.site.design.searchStates + ' states; banked ' + best.site.design.banked + '; ' + best.site.design.features.join(', ') + '; ':'') + (best.decor ? 'with optional scenery':'without scenery') + ' | spare estimated budget ' + (isFinite(room) ? engines.config.money(room):'unlimited'));
                    }
                    engines.designCache.activeDesign = null;
                    if (asyncPlanning && !state.dry)engines.growthPolicy.noteCoasterSearch(policy.eligible, true);
                    if (deferFallback)return null;
                    if(!atmOnly&&available.length){
                        var network=engines.networkExpansion.readyPlan(s,cashBudget,false),land=null,prep=null;
                        if(!best&&state.terrainWork)prep=engines.preparationPlanner.preparationPlan(engines.libraryJobs.mobileLibrary()?available.slice(0,1):available,engines.libraryJobs.mobileLibrary()?allScan.slice(0,1):allScan,p,cashBudget);
                        if(!best&&engines.acquisitionAvailability.allowed()&&engines.investmentDecision.canExplore(available,cashBudget))land=engines.landPurchasePlanner.landPurchasePlan(available,allScan,p,cashBudget,s,true);
                        best=engines.investmentDecision.choose([best,network,land,prep],cashBudget,s,true)||best;
                    }
                    return completeScan();
                }
                function completeScan(){
                    if(flatRescue&&best&&best.construction&&best.kind.flat&&!best.kind.tracked)best.recoveryPriority=true;
                    state.cursor = (mapBase + n) % total;
                    engines.growthPolicy.notePlacementRound(best, available.concat(Object.keys(terrainCandidates).map(function(t){
                        return terrainCandidates[t];
                    })));
                    state.buildNote = best ? best.label:!allAnchors ? 'No owned flat path found; checking other map tiles':'No valid site; rotating height layers / expansion';
                    if (!best)state.trace.unshift('No valid site in current bounded scan (' + state.noSiteRounds + ' rounds); next round checks other anchors/types.');
                    return best;
                }
                return asyncPlanning ? scanAsync():scanSynchronously();
            }
            // afterMap
            function completeMap(){
                var result = afterMap();
                if (result !== engines.workScheduler.PLAN_PENDING){
                    state.busy = false;
                    state.lastTick = date.ticksElapsed;
                    onPlan(result);
                }
            }
            if (!asyncPlanning){
                for (; mapAt < n; mapAt++)discoverTile(mapAt);
                zonesToSurvey.forEach(engines.zoneSurvey.surveyZone);
                Object.keys(state.anchorCache).forEach(checkAnchor);
                return afterMap();
            }
            function mapSlice(){
                var start = Date.now(), count = 0;
                engines.mapSurvey.tileCache = {};
                try{
                    if (viewSeed){
                        viewSearch();
                        state.buildNote = 'Checking paths near park view';
                        engines.workScheduler.schedulePlanning(mapSlice);
                        return;
                    }
                    if (localAt < localPoints.length){
                        while (localAt < localPoints.length && count++ < 48 && Date.now() - start < 4)discoverPoint(localPoints[localAt++]);
                        engines.workScheduler.schedulePlanning(mapSlice);
                        return;
                    }
                    if (mapAt < n){
                        while (mapAt < n && count++ < 48 && Date.now() - start < 4)discoverTile(mapAt++);
                        if(seekPath&&firstAnchorAt<0)state.cursor=(mapBase+mapAt)%total;
                        // Keep finding the first owned path in this same planning round, without
                        // waiting a full AI decision interval after every 512 irrelevant tiles.
                        if (seekPath && firstAnchorAt < 0 && mapAt >= n && n < total)n = Math.min(total, n + 512);
                        if (!quickMap && seekPath && firstAnchorAt >= 0 && !zonesToSurvey.length){
                            var seed = state.anchorCache[Object.keys(state.anchorCache)[0]];
                            for (var dx = - 6; dx <= 6; dx += 6)for (var dy = - 6; dy <= 6; dy += 6)zonesToSurvey.push({x:seed.x + dx, y:seed.y + dy});
                        }
                    }
                    else if (zoneAt < zonesToSurvey.length){
                        engines.zoneSurvey.surveyZone(zonesToSurvey[zoneAt++]);
                    }
                    else {
                        if (!anchorKeys){
                            var keys=Object.keys(state.anchorCache), groups={}, ordered=[], seen={};
                            // Rotate within and across XYZ sectors; recheck every sampled path live.
                            keys.forEach(function(k){var a=state.anchorCache[k],id=Math.floor(a.x/12)+':'+Math.floor(a.y/12)+':'+a.z;(groups[id]||(groups[id]=[])).push(k);});
                            var ids=Object.keys(groups), shift=ids.length?(state.placementPass*7)%ids.length:0;
                            ids=ids.slice(shift).concat(ids.slice(0,shift));
                            var max=Math.min(keys.length,96+Math.min(96,state.noSiteRounds*16));
                            for(var tier=0;ordered.length<max&&tier<keys.length;tier++){
                                var before=ordered.length;
                                ids.forEach(function(id){
                                    var g=groups[id];if(tier>=g.length||ordered.length>=max)return;
                                    var k=g[(state.placementPass+tier)%g.length];if(!seen[k]){seen[k]=true;ordered.push(k);}
                                });
                                if(ordered.length===before)break;
                            }
                            anchorKeys=ordered;
                        }
                        while (anchorAt < anchorKeys.length && count++ < 48 && Date.now() - start < 4)checkAnchor(anchorKeys[anchorAt++]);
                        if (anchorAt === anchorKeys.length){
                            completeMap();
                            return;
                        }
                    }
                    state.buildNote = seekPath && firstAnchorAt < 0 ? 'Finding owned path: ' + mapAt + '/' + total + ' tiles':'Surveying map ' + mapAt + '/' + n + ' | zones ' + zoneAt + '/' + zonesToSurvey.length;
                    engines.workScheduler.schedulePlanning(mapSlice);
                }finally{
                    engines.mapSurvey.tileCache = null;
                }
            }
            engines.workScheduler.schedulePlanning(mapSlice);
            return engines.workScheduler.PLAN_PENDING;
        }
        // afterCatalog
        if (!asyncPlanning){
            for (i = 0; i < engines.rideCatalog.CATALOG.length; i++)catalogOne(i);
            return afterCatalog();
        }
        var candidateIndexes = [];
        engines.rideCatalog.CATALOG.forEach(function(k, ix){
            if (!scopedTypes[k.type] || atmOnly && k.type !== 45 || !state.atm && k.type === 45)return;
            if (starter && starterTypes.indexOf(k) < 0)return;
            candidateIndexes.push(ix);
        });
        if (candidateIndexes.length > 1){
            var shift = state.cycles % candidateIndexes.length;
            candidateIndexes = candidateIndexes.slice(shift).concat(candidateIndexes.slice(0, shift));
            // Rank at least one ready coaster before the global ranking time limit can
            // be consumed by lower-priority rides. The staged catalog already rotates types.
            if (state.profile === 2 && !starter && !engines.scenario.guestPreference().gentle)candidateIndexes.sort(function(a, b){
                var x = engines.rideCatalog.CATALOG[a], y = engines.rideCatalog.CATALOG[b], xc = x.cat === 'rollercoaster', yc = y.cat === 'rollercoaster';
                var xa = Object.prototype.hasOwnProperty.call(engines.inventory.catalogLastConsidered, x.type) ? engines.inventory.catalogLastConsidered[x.type]: - 1, ya = Object.prototype.hasOwnProperty.call(engines.inventory.catalogLastConsidered, y.type) ? engines.inventory.catalogLastConsidered[y.type]: - 1;
                return (x.tracked && y.tracked ? xa - ya:0) || Number(yc) - Number(xc) || (xc && yc ? engines.buildPriority.varietyPriority(y, counts[y.type] || 0, engines.buildPriority.buildPriority(y, false)) - engines.buildPriority.varietyPriority(x, counts[x.type] || 0, engines.buildPriority.buildPriority(x, false)):0);
            });
            if (!starter && (growthDemand || state.noSiteRounds >= 2)){
                var alt = candidateIndexes.findIndex(function(i){
                    return engines.rideCatalog.CATALOG[i].cat !== 'rollercoaster' && engines.rideCatalog.CATALOG[i].flat;
                });
                if (alt > 1)candidateIndexes.splice(1, 0, candidateIndexes.splice(alt, 1)[0]);
            }
            if (!starter && state.profile > 0 && (growthDemand || state.noSiteRounds >= 1 || state.rideDryRounds >= 2)){
                var creativeAt = candidateIndexes.findIndex(function(i){
                    return engines.compactDesign.compactProceduralAllowed(engines.rideCatalog.CATALOG[i]);
                });
                if (creativeAt > 0)candidateIndexes.unshift(candidateIndexes.splice(creativeAt, 1)[0]);
            }
        }
        if (!starter && (state.profile === 2 || coasterFocus)){
            candidateIndexes.sort(function(a, b){
                var x = engines.rideCatalog.CATALOG[a], y = engines.rideCatalog.CATALOG[b];
                if(coasterFocus && (x.cat==='rollercoaster') !== (y.cat==='rollercoaster'))return x.cat==='rollercoaster'?-1:1;
                var trackOrder = Number(!!x.tracked) - Number(!!y.tracked);
                if (trackOrder || !x.tracked)return trackOrder;
                var xa = Object.prototype.hasOwnProperty.call(engines.inventory.catalogLastConsidered, x.type) ? engines.inventory.catalogLastConsidered[x.type]: - 1, ya = Object.prototype.hasOwnProperty.call(engines.inventory.catalogLastConsidered, y.type) ? engines.inventory.catalogLastConsidered[y.type]: - 1;
                return xa - ya;
            });
        }
        var catalogEntries=[];
        candidateIndexes.forEach(function(ix){
            var k=engines.rideCatalog.CATALOG[ix];
            if(k.cat==='rollercoaster'&&k.tracked&&!starter&&!atmOnly){
                if(state.trackSource!==1)catalogEntries.push({ix:ix,source:'custom'});
                if(state.trackSource!==3)catalogEntries.push({ix:ix,source:'prebuilt'});
            }else catalogEntries.push({ix:ix,source:null});
        });
        // Essential facilities must be considered before spending time on designs.
        var essential=function(entry){return urgentServices.indexOf(engines.rideCatalog.CATALOG[entry.ix].type)>=0;};
        catalogEntries=catalogEntries.filter(essential).concat(catalogEntries.filter(function(entry){return !essential(entry);}));
        // In a due-coaster pass give a concrete ordinary fallback an early lane too.
        if(coasterFocus&&!flatRescue){
            var fi=catalogEntries.findIndex(function(entry){var k=engines.rideCatalog.CATALOG[entry.ix];return !k.tracked&&!essential(entry);});
            if(fi>2)catalogEntries.splice(2,0,catalogEntries.splice(fi,1)[0]);
        }
        if(flatRescue){
            // Stable partition: native ordinary rides and services first, existing
            // ranked coaster lanes remain available if no compact site works.
            var flatEntry=function(entry){var k=engines.rideCatalog.CATALOG[entry.ix];return !k.tracked;};
            catalogEntries=catalogEntries.filter(flatEntry).concat(catalogEntries.filter(function(entry){return !flatEntry(entry);}));
        }
        var catalogAt = 0, catalogWork = null, catalogSlices = 0, totalRankingSlices = 0;
        // A ready network reservation can return synchronously from afterCatalog.
        // Every terminal result MUST reach the original async decision callback.
        function completeCatalog(){
            var result=afterCatalog();
            if(result!==engines.workScheduler.PLAN_PENDING){
                state.busy=false;
                state.lastTick=date.ticksElapsed;
                onPlan(result);
            }
        }
        function catalogSlice(){
            var started = Date.now(), count = 0, publishedLength=available.length;
            engines.mapSurvey.tileCache = {};
            engines.designCache.designTarget = savedTarget;
            engines.designCache.designQuota = remainingQuota;
            try{
                while (catalogAt < catalogEntries.length && count++ < 8 && Date.now() - started < 4){
                    var entry=catalogEntries[catalogAt],ix = entry.ix, tracked = engines.rideCatalog.CATALOG[ix].tracked;
                    if (!tracked){
                        catalogOne(ix,entry.source);
                        catalogAt++;
                        continue;
                    }
                    if (!catalogWork){
                        catalogWork = engines.workScheduler.startWork();
                        catalogSlices = 0;
                        if (!state.dry)engines.inventory.catalogLastConsidered[engines.rideCatalog.CATALOG[ix].type] = engines.inventory.catalogRound - 1;
                    }
                    catalogSlices++;
                    totalRankingSlices++;
                    var traceLength = state.trace.length, availableLength = available.length, res = engines.workScheduler.resumeWork(catalogWork, 'candidate ranking', function(){
                        catalogOne(ix,entry.source);
                    });
                    if (!res.done){
                        state.trace.length = traceLength;
                        available.length = availableLength;
                        if (catalogSlices >= 96){
                            var completed=catalogWork.rankProgress&&catalogWork.rankProgress[engines.rideCatalog.CATALOG[ix].type+':'+(entry.source||'both')];
                            var partial=completed?Object.keys(completed).map(function(k){return completed[k];}).sort(function(a,b){return b.score-a.score;}):[];
                            if(partial.length){
                                catalogOne(ix,entry.source,partial);
                                state.trace.push('Ranking budget reached: retained '+partial.length+' fully scored ready layouts for placement (remaining work rotates)');
                            }
                            state.trace.push("Ranking deferred ("+(entry.source||"mixed")+"): " + engines.rideCatalog.CATALOG[ix].name+" | retained "+available.filter(function(it){return it.kind.type===engines.rideCatalog.CATALOG[ix].type&&it.design;}).length+" earlier ready designs");
                            catalogAt++;
                            catalogWork = null;
                        }
                        break;
                    }
                    catalogAt++;
                    catalogWork = null;
                    break;
                }
                if(!state.dry&&!atmOnly&&available.length>publishedLength){
                    engines.networkExpansion.request(available.slice().sort(engines.buildPriority.compareBuild),p,cashBudget,s);
                }
                // Place researched missing basics before long coaster ranking.
                if(state.noSiteRounds===0&&!catalogWork&&available.some(function(it){return basicMissing[it.kind.type];})&&
                    (catalogAt===catalogEntries.length||!essential(catalogEntries[catalogAt]))){
                    completeCatalog();return;
                }
                if (flatRescue && !catalogWork && (catalogAt===catalogEntries.length ||
                    engines.rideCatalog.CATALOG[catalogEntries[catalogAt].ix].tracked) && available.some(function(it){
                       return it.kind.flat&&!it.kind.tracked&&it.priority<5;
                    }) && !available.some(function(it){return it.priority>=5;})){
                    completeCatalog();
                    return;
                }
                var rankedCoaster=available.some(function(it){return it.kind.cat==='rollercoaster'&&it.design;});
                var rankedOrdinary=available.some(function(it){return !it.kind.tracked;});
                var ordinaryPending=catalogEntries.slice(catalogAt).some(function(entry){return !engines.rideCatalog.CATALOG[entry.ix].tracked;});
                var completedPair=catalogAt>0&&(catalogAt===catalogEntries.length||catalogEntries[catalogAt].ix!==catalogEntries[catalogAt-1].ix);
                if(!state.dry&&!starter&&!atmOnly&&coasterFocus&&!flatRescue&&!catalogWork&&completedPair&&rankedCoaster&&(rankedOrdinary||!ordinaryPending)){
                    state.trace.unshift('Ready ranked coaster + fallback: go to placement now; remaining types rotate next round');
                    completeCatalog();return;
                }
                if (catalogAt === catalogEntries.length || (totalRankingSlices >= 112 && available.length && !catalogWork || flatRescue && totalRankingSlices >= 48 && available.some(function(it){
                    return it.kind.flat && !it.kind.tracked && it.priority < 5;
                }) && !available.some(function(it){
                    return it.priority >= 5;
                }))){
                    completeCatalog();
                    return;
                }
                state.buildNote = 'Ranking '+(catalogEntries[catalogAt].source||'construction')+' '+catalogAt+'/'+catalogEntries.length;
                engines.workScheduler.schedulePlanning(catalogSlice);
            }finally{
                remainingQuota = engines.designCache.designQuota;
                engines.designCache.designQuota = null;
                engines.designCache.designTarget = null;
                engines.mapSurvey.tileCache = null;
            }
        }
        engines.workScheduler.schedulePlanning(catalogSlice);
        return engines.workScheduler.PLAN_PENDING;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        constructionPlan: constructionPlan
    });
}
