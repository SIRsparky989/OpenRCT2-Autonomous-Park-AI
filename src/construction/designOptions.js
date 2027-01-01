/*
 * Autonomous Park AI v0.22.0 – construction/designOptions
 * Owns design options responsibilities.
 * Explicit dependencies: circuitDesign, coasterEngineering, coasterStrategy, compactDesign, constructionCosts, courseComposer, courseQuality, designCache, designExperience, designShortlist, globalMemory, importFailures, launchDesign, launchQuality, layoutOriginality, libraryJobs, localTracks, nativeCapabilities, parkState, physics, qualityMemory, rideDemand, rideRequirements, runtimeJobs, scenario, trackCreativity, trackGeometry, trackLibrary, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createDesignOptionsMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function designOptions(kind, budget, sourceOnly){
        var out = [], gentle = engines.scenario.guestPreference().gentle, p = gentle ? 0:state.profile, goal = state.designGoals[kind.type], duplicateCount = 0, similarCount = 0, failedCount = 0, energyRejects = 0, cooling = 0;
        var considerIndex = 0, modeMix=kind.cat==='rollercoaster'?engines.launchQuality.portfolio():null;
        function consider(d){
            if (!engines.workScheduler.planningWork){
                considerRaw(d);
                return;
            }
            var i = considerIndex++, w = engines.workScheduler.workCell('consider:' + kind.type + ':' + (sourceOnly||'both') + ':' + i);
            if (!w.done){
                var old = out.length, counts = [duplicateCount, similarCount, failedCount, energyRejects, cooling];
                considerRaw(d);
                w.delta = [duplicateCount - counts[0], similarCount - counts[1], failedCount - counts[2], energyRejects - counts[3], cooling - counts[4]];
                w.result = out.slice(old);
                w.done = true;
            }
            else {
                duplicateCount += w.delta[0];
                similarCount += w.delta[1];
                failedCount += w.delta[2];
                energyRejects += w.delta[3];
                cooling += w.delta[4];
                out = out.concat(w.result);
            }
            // The foreground may reach its time allowance before completing a whole
            // catalog entry. Retain each fully scored result, not half-evaluated work.
            var pw=engines.workScheduler.planningWork;
            if(w.result.length){
                var key=kind.type+':'+(sourceOnly||'both'),progress=pw.rankProgress||(pw.rankProgress=Object.create(null)),ready=progress[key]||(progress[key]=Object.create(null));
                w.result.forEach(function(o){ready[o.design.signature]=o;});
            }
        }
        function rankedCircuit(){
            var args = Array.prototype.slice.call(arguments);
            return engines.workScheduler.workOnce('candidate:' + kind.type + ':' + args.join(','), function(){
                return engines.circuitDesign.circuit.apply(null, args);
            });
        }
        function considerRaw(d){
            if (!d || !engines.rideDemand.boatHireAllowed(kind) || engines.qualityMemory.qualityHeld(kind) || kind.type === 8 && d.openTrack || engines.constructionCosts.estimate(kind, d) > budget)return;
            if (gentle && kind.cat === 'rollercoaster' && (d.inversions > 0 || d.hill > 4 || d.openTrack))return;
            if (engines.importFailures.importTrackBlocked(kind, d)){
                cooling++;
                return;
            }
            if (kind.advanced && kind.cat === 'rollercoaster' && !d.library)d = engines.physics.optimizeLifts(d);
            if (kind.dynamicNative && !engines.nativeCapabilities.nativeDesignAllowed(kind, d))return;
            if (!engines.courseQuality.enforceCourse(kind, d)){
                energyRejects++;
                return;
            }
            if (!d.library && !d.openTrack && kind.cat === 'rollercoaster' && (p === 2 || d.steps.some(function(t){
                return engines.trackGeometry.inversionPiece(t.type);
            } ))){
                var ph = engines.physics.coasterPhysics(d), range = engines.trackGeometry.coasterHeightRange(kind.type);
                // Physics model is a prediction, not a native ride test.
                // Keep completed legal geometry eligible; penalize estimated stalls below.
                d.physics = ph;
            }
            var m = engines.designExperience.designStats(kind.type, d);
            if (kind.advanced || engines.rideDemand.flexibleTrack(kind)){
                var match = engines.layoutOriginality.compareLayouts(kind.type, d, engines.layoutOriginality.layoutMetrics(d));
                if (match.exact){
                    duplicateCount++;
                    return;
                }
                if (match.globalRejected){
                    failedCount++;
                    return;
                }
                if (kind.cat !== 'rollercoaster' && m.fail > 0){
                    failedCount++;
                    return;
                }
                if (p === 2 && match.near && kind.cat !== 'rollercoaster'){
                    similarCount++;
                    return;
                }
            }
            var avg = m.n ? m.sum / m.n:55;
            var globalEvidence=kind.cat==='rollercoaster'?engines.globalMemory.assess(kind.type,d):{score:0,reject:false};
            if(globalEvidence.reject){failedCount++;engines.learningDecisionAudit.note(kind.type,d,'reject','exact globally failed test');return;}
            if(kind.cat==='rollercoaster'&&d.library&&engines.coasterStrategy.adaptive()&&!engines.coasterStrategy.referenceEligible(kind,d)&&!globalEvidence.proven){
                engines.learningDecisionAudit.note(kind.type,d,'defer','adaptive prebuilt requires positive reference or measured evidence');return;
            }
            var engineering=engines.coasterEngineering.estimate(kind,d);if(engineering.reject){failedCount++;engines.learningDecisionAudit.note(kind.type,d,'reject',engineering.reason);return;}
            var score = (goal && goal.direction === 'different' && engines.designExperience.goalMatch(d, goal) ? 35:0) + avg + 18 / Math.sqrt(m.n + 1) - m.fail * 8 + (p - 1) * Math.min(d.steps.length, 100) * .18 - (p === 0 ? d.steps.length * .4:0) + (d.form ? 8:0);
            if(d.physics&&!d.physics.ok)score-=50;
            if (kind.advanced){
                var desired = goal && goal.direction === 'higher' ? Math.min(p === 2 ? 28:10, goal.hill + 2):d.special ? (p === 2 ? 8:7):p === 2 && kind.cat === 'rollercoaster' ? engines.trackGeometry.coasterHeightRange(kind.type)[0] + 3:d.free && p === 2 ? 8:p === 0 ? 1:2;
                if(d.composedCourse&&!gentle)desired=engines.courseComposer.ambitions(kind,0).h;
                score -= Math.abs(d.hill - desired) * (d.composedCourse?3:12);
                if (d.special)score += (p === 2 ? 30:p === 1 ? 12: - 15) + Math.min(d.inversions || 0, 2) * 2;
                if (goal)score += engines.designExperience.goalMatch(d, goal) ? (goal.severe ? 180:65):(goal.severe ? (kind.cat==='rollercoaster'?-60:-180): - 35);
            }
            if (d.free){
                var physics = state.physicsFeedback[kind.type] || {}, flatTurns = d.steps.filter(function(t){
                    return [16, 17, 42, 43, 50, 51].indexOf(t.type) >= 0;
                }).length;
                score += (p === 2 ? 28:p === 1 ? 16:5) + Math.min(d.banked, 12) * 3 + engines.libraryJobs.cachedCharacter(kind, d);
                if (m.lateral > 1.8 || state.bankFeedback[kind.type])score += d.banked * 8 - flatTurns * 4;
                if (physics.stalls){
                    score += Math.min(physics.stalls, 3) * (d.hill * 5 - d.inversions * 9);
                    if (d.hill <= physics.failedHill && d.inversions >= physics.failedInversions)score -= 90;
                }
                if (physics.highVertical)score -= d.hill * 5 + d.inversions * 4;
                if (physics.lowAir)score += d.features.filter(function(x){
                    return x.indexOf('lift/drop') === 0 || x.indexOf('airtime hill') === 0;
                }).length * 12;
                if (kind.type === 68)score += d.hill * 5 + d.banked * 2;
                if (kind.type === 17)score += d.features.filter(function(x){
                    return /helix|S left|S right/.test(x);
                }).length * 9;
                if (kind.type === 52)score += d.features.filter(function(x){
                    return /lift\/drop|elevated return|airtime hill/.test(x);
                }).length * 7;
            }
            var stall = state.physicsFeedback[kind.type];
            if (stall && stall.stalls && !d.free && kind.advanced){
                score += Math.min(stall.stalls, 3) * (d.hill * 4 - (d.inversions || 0) * 8);
                if (d.hill <= stall.failedHill && (d.inversions || 0) >= stall.failedInversions)score -= 90;
            }
            if (m.fail && m.n === m.fail)score -= kind.cat === 'rollercoaster' ? 20:60;
            if(kind.cat==='rollercoaster'&&match)score -= (match.failedFamily?24:0)+(match.near?18:0);
            var metrics = null, novelty = 0;
            if (kind.advanced){
                metrics = engines.layoutOriginality.layoutMetrics(d);
                novelty = Math.round(100 * (1 - match.similarity));
                score += Math.min(metrics.complexity, 40) * [.15, .55, 1.0][p] + novelty * [.03, .16, .30][p];
                if (metrics.oval)score -= kind.cat==='rollercoaster'?[25,65,125][p]:[0,25,120][p];
                if (kind.cat === 'rollercoaster' && p === 2){
                    var cp = engines.trackGeometry.trackProfile(kind.type);
                    score += engines.courseQuality.coasterCourseQuality(kind, d).score * 1.5 + engines.libraryJobs.cachedCharacterScore(kind, d, metrics);
                    if (cp.bank && d.physics)score -= d.physics.fastFlat * 12;
                }
                if (p === 2 && metrics.left && metrics.right)score += 25;
                if (kind.type === 19 && d.steps.some(function(t){
                    return engines.trackGeometry.isCork(t.type);
                }))score += p === 2 ? 20:p === 1 ? 10:0;
                if (p === 2 && kind.cat === 'rollercoaster' && metrics.longest > (cp.large || cp.airtime ? 36:cp.mouse ? 6:20))score -= (metrics.longest - (cp.large || cp.airtime ? 36:cp.mouse ? 6:20));
            }
            if(modeMix)score+=engines.launchQuality.varietyBias(kind,d,modeMix);
            if (kind.type === 90 || kind.type === 101){
                score += ([3, 23, 35, 36].indexOf(d.operatingMode) >= 0 ? 85: - 100) + Math.min(4, d.inversions || 0) * 22;
            }
            score += engines.coasterStrategy.designBias(kind,d,globalEvidence);
            if(d.composedCourse)score+=[15,32,55][p];
            if(kind.cat==='rollercoaster'&&!d.openTrack&&!d.library){
                var c=engines.courseQuality.coasterCourseQuality(kind,d);
                score+=c.score*[.25,.4,.55][p];
                if(!c.ok)score-=gentle?15:55;
                if(d.physics)score-=Math.min(70,d.physics.fastFlat*8+d.physics.wastedLift*6);
            }
            score += (engineering.known ? 35 : 0) + engineering.score + globalEvidence.score + engines.trackCreativity.score(kind,d,metrics) + engines.rideRequirements.score(kind,d) + engines.gameMechanics.designBias(kind,d,globalEvidence);
            if(kind.cat==='rollercoaster')score+=engines.globalMemory.telemetryScore(kind.type,d);
            out.push({design:d, score:score, stats:m, metrics:metrics, novelty:novelty});
        }
        if (sourceOnly!=='custom' && kind.tracked && state.trackSource !== 3){
            var imported = engines.workScheduler.workOnce('library-snapshot:' + kind.type, function(){
                var ds = engines.trackLibrary.libraryDesigns(kind).slice();
                ds.sort(function(a,b){
                    return Number(engines.coasterStrategy.referenceEligible(kind,b))-Number(engines.coasterStrategy.referenceEligible(kind,a))||
                        engines.coasterStrategy.referenceScore(b,null)-engines.coasterStrategy.referenceScore(a,null)||a.steps.length-b.steps.length;
                });
                // The validated library may contain many layouts of one type. Rotate a
                // small batch through each live planning pass; keep the snapshot stable
                // when a cooperative work slice resumes.
                if (engines.runtimeJobs.slicedRuntime && engines.workScheduler.planningWork && ds.length > 6){
                    var size = engines.compactDesign.compactProceduralAllowed(kind) ? 4:8, rest = ds.slice(2), off = (Math.max(0, state.cycles - 1) * size) % rest.length, batch = ds.slice(0, 2).concat(rest.slice(off).concat(rest.slice(0, off)).slice(0, size));
                    if (state.noSiteRounds >= 1 || state.rideDryRounds >= 2){
                        var small = ds.filter(function(d){
                            return engines.constructionCosts.estimate(kind, d) <= budget && !engines.importFailures.importTrackBlocked(kind, d);
                        }).reduce(function(a, d){
                            return !a || engines.designShortlist.footprintArea(kind, d) < engines.designShortlist.footprintArea(kind, a) ? d:a;
                        }, null);
                        if (small && batch.indexOf(small) < 0)batch[batch.length - 1] = small;
                    }
                    return batch;
                }
                return ds;
            });
            if (engines.localTracks.localTracks)state.trace.push(kind.name+' | '+engines.trackLibrary.indexReport(kind)+' | scoring '+imported.length+' imported layouts');
            imported.forEach(consider);
            if (cooling)state.trace.push(kind.name + ' | ' + cooling + ' imported layouts on calendar retry hold');
        }
        if(sourceOnly==='prebuilt'){
            state.trace.push(kind.name+' | imported accepted '+out.length+' | rejected geometry/quality '+energyRejects+' | duplicate '+duplicateCount+' | similar '+similarCount+' | failed '+failedCount+' | cooldown '+cooling);
            return out.sort(function(a,b){return b.score-a.score;});
        }
        if (sourceOnly!=='prebuilt' && state.trackSource !== 1 && engines.compactDesign.compactProceduralAllowed(kind))engines.compactDesign.compactCreativeDesigns(kind, budget).forEach(function(d){
            if (kind.cat==='rollercoaster'||!goal || !goal.severe || engines.designExperience.goalMatch(d, goal))consider(d);
        });
        if (kind.cat === 'rollercoaster' && state.trackSource !== 1 && engines.launchDesign.launchEligible(kind))engines.launchDesign.launchAlternatives(kind, 3).forEach(consider);
        if (state.trackSource!==1 && !gentle && kind.dynamicNative && engines.nativeCapabilities.nativeCapability(kind.type).heartline)engines.workScheduler.workOnce('heartline:' + kind.type, function(){
            return engines.launchDesign.heartlineAlternatives(kind, budget);
        }).forEach(consider);
        // Classic Mini uses verified compact macros + site-led native vocabulary, not unrestricted generic recipes.
        if (kind.tracked && state.trackSource === 1 || kind.importOnly && kind.cat !== 'rollercoaster')return out.sort(function(a, b){
            return b.score - a.score;
        });
        if (kind.advanced && !gentle && (!kind.dynamicNative || !out.some(function(o){
            return o.design.compactCreative;
        }) || state.cycles % 3 === 0) && (kind.cat !== 'rollercoaster' || engines.nativeCapabilities.nativeCapability(kind.type) && engines.nativeCapabilities.nativeCapability(kind.type).circuit))engines.workScheduler.workOnce("freeCandidates:" + kind.type, function(){
            return engines.designCache.freeDesigns(kind).slice();
        }).forEach(consider);
        // Mixed mode still prepares custom designs, but on two of three live
        // rounds, usable ready candidates can go straight to fit testing.
        // Never skip the full search if there is no ready candidate, if a learned
        // repair goal needs new geometry, or when using the procedural-only mode.
        var quickDesign = engines.runtimeJobs.slicedRuntime && engines.workScheduler.planningWork && state.trackSource !== 1 && !gentle && !goal && out.some(function(o){
            return !o.design.library&&(!o.design.physics||o.design.physics.ok)&&engines.courseQuality.coasterCourseQuality(kind,o.design).ok;
        }) && (state.cycles % 3 !== 0 || out.some(function(o){
            return o.design.compactCreative;
        }) && (state.noSiteRounds >= 1 || state.rideDryRounds >= 2));
        if (quickDesign){
            state.trace.push(kind.name + ' | ready procedural and imported options compete; further custom alternatives rotate in');
            return out.sort(function(a, b){
                return b.score - a.score;
            });
        }
        if (kind.dynamicNative){
            if (kind.cat!=='rollercoaster'&&goal && goal.severe)out = out.filter(function(o){
                return engines.designExperience.goalMatch(o.design, goal);
            });
            if (energyRejects || duplicateCount || similarCount || failedCount)state.trace.push(kind.name + ' | rejected: energy ' + energyRejects + ', duplicate ' + duplicateCount + ', similar ' + similarCount + ', failed ' + failedCount);
            return out.sort(function(a, b){
                return b.score - a.score;
            });
        }
        if (kind.advanced){
            if (!kind.freeOnly && !(p === 2 && kind.cat === 'rollercoaster' && kind.type !== 4)){
                var hr = p === 2 && kind.cat === 'rollercoaster' ? engines.trackGeometry.coasterHeightRange(kind.type):[1, 3];
                for (var h = hr[0]; h <= Math.min(hr[1], hr[0] + 3); h++)for (var a = 4; a <= 6 + p; a++)for (var f = 0; f <= 1; f++)consider(rankedCircuit(a, 2 * h + 5, Math.min(a, 3), f, h, true));
                // Explicit standard track groups: looping has vertical loops; corkscrew and twister have both.
                var specialKinds = kind.type === 15 ? [1, 2]:kind.type === 19 || kind.type === 51 ? [1, 2, 3, 4]:[];
                if (p > 0) specialKinds.forEach(function(sp){
                    for (var h = p === 2 ? hr[0]:14; h <= (p === 2 ? Math.min(hr[1], hr[0] + 3):16); h++)for (var a = 5; a <= 7; a += 2){
                        consider(rankedCircuit(a, 2 * h + 5, 3, 0, h, true, sp));
                        if (p === 2)consider(rankedCircuit(a, 2 * h + 5, 4, 1, h, true, sp));
                    }
                });
            }
        }
        else for (var a = 3; a <= 5 + p; a++)for (var b = 1; b <= 2 + p; b++)for (var st = 2; st <= Math.min(a, 3 + (p === 2 ? 1:0)); st++){
            consider(rankedCircuit(a, b, st));
            if (b >= 2)consider(rankedCircuit(a, b, st, 1, 0, false));
        }
        if (kind.cat!=='rollercoaster'&&kind.advanced && goal && goal.severe){
            out = out.filter(function(o){
                return engines.designExperience.goalMatch(o.design, goal);
            });
        }
        if (energyRejects)state.trace.push(kind.name + ' energy/height rejects: ' + energyRejects + ' (drop, inversion crest or estimated stall)');
        if (kind.advanced && (duplicateCount || similarCount || failedCount))state.trace.push(kind.name + ' design rejects: exact ' + duplicateCount + ' | similar >=85% ' + similarCount + ' | failed ' + failedCount);
        if (kind.advanced && !out.length){
            var cache = engines.designCache.freeDesignCache[kind.type + ':' + p];
            if (cache)cache.round = - 1000;
        }
        // Launch candidates entered the common quality/learning path above.
        // Do not reinsert them through a second ranking path that could bypass
        // negative teaching evidence or mode diversity.
        out.sort(function(a, b){
            return b.score - a.score || a.design.steps.length - b.design.steps.length;
        });
        return out;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        designOptions: designOptions
    });
}
