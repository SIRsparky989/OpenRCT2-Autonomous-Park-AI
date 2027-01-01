/*
 * Autonomous Park AI v0.22.0 – research/stagedCatalog
 * Owns staged catalog responsibilities.
 * Explicit dependencies: buildPriority, growthPolicy, inventory, nativeCapabilities, parkState, rideCatalog, rideDemand
 * Private variables and functions remain in this motor closure.
 */
function createStagedCatalogMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function stageCatalog(inv, s, budget, calendar, advance, deferConsideration){
        engines.inventory.ensureCatalog(true);
        if (!engines.inventory.catalogState)return {items:inv, foundation:false, needRide:false, services:[]};
        var c = engines.inventory.catalogState, records = engines.inventory.catalogRecords(inv), changed = false;
        // A loaded ride object may expose its stable identifier only after the first
        // park callback. Promote the initial slot fallback instead of treating it
        // as a newly unlocked vehicle.
        if (advance)records.forEach(function(r){
            if (r.key !== r.slot){
                [c.base, c.admitted].forEach(function(table){
                    if (table[r.slot]){
                        table[r.key] = true;
                        delete table[r.slot];
                        changed = true;
                    }
                });
            }
        });
        function isBase(r){
            return !!(c.base[r.key] || c.base[r.slot]);
        }
        function isAdmitted(r){
            return !!(c.admitted[r.key] || c.admitted[r.slot]);
        }
        var base = records.filter(isBase), additions = records.filter(function(r){
            return !isBase(r) && !isAdmitted(r);
        });
        var types = {};
        records.forEach(function(r){
            types[r.item.rideType] = true;
        });
        var opened = {}, rideCounts = {}, liveRides = map.rides;
        liveRides.forEach(function(r){
            if (r.status === 'open')opened[r.type] = true;
            rideCounts[r.type] = (rideCounts[r.type] || 0) + 1;
        });
        var missing = engines.inventory.ESSENTIALS.filter(function(t){
            return types[t] && !opened[t];
        });
        var anyShop = map.rides.some(function(r){
            return r.status === 'open' && (r.classification === 'stall' || r.classification === 'facility');
        });
        // If a scenario offers no essentials yet, a researched ordinary stall can satisfy
        // the opening requirement. Never require facilities that aren't available.
        var normalShops = [28, 30, 36, 32, 35, 48].filter(function(t){
            return types[t];
        });
        if (!missing.length && !anyShop && normalShops.length)missing = [normalShops[0]];
        // A sandbox may be emptied in an existing save. A stored ready flag
        // must never send an empty park straight to expensive coaster ranking.
        if (advance && state.running && c.ready && !s.rides){
            c.ready = false;
            changed = true;
        }
        var foundation = !c.ready && !(s.openRides > 0 && !missing.length) || state.running && !s.rides;
        if (!foundation && !c.ready && advance){
            c.ready = true;
            changed = true;
        }
        function canBuildRide(r){
            var k = engines.inventory.catalogKind(r.item.rideType);
            return k && k.flat && engines.rideDemand.catalogBuildable(k, budget, calendar);
        }
        function canBuildCompact(r){
            var k = engines.inventory.catalogKind(r.item.rideType);
            return canBuildRide(r) && !k.tracked;
        }
        function admitGroup(group){
            if (!advance || !group.length)return;
            group.forEach(function(r){
                if (!isBase(r) && !isAdmitted(r)){
                    c.admitted[r.key] = true;
                    changed = true;
                }
            });
        }
        // A research unlock (including Own All Rides) is visible immediately:
        // admission is no longer simulated by a one-type-per-round gate.
        if (advance){
            additions.forEach(function(r){
                c.admitted[r.key] = true;
                changed = true;
            });
            if (changed || engines.inventory.catalogStorageIssue)engines.inventory.saveCatalog();
        }
        var allowed = records.slice();
        engines.inventory.catalogInventory = allowed.map(function(r){
            return r.item;
        });
        var scoped = engines.inventory.catalogInventory.slice(), needRide = foundation && s.openRides === 0 && s.rides === 0, services = [];
        if (foundation){
            var ridesOnly = scoped.filter(function(r){
                return canBuildRide({item:r});
            });
            services = missing.filter(function(t){
                return scoped.some(function(r){
                    return r.rideType === t;
                });
            });
            if (needRide && ridesOnly.length)scoped = ridesOnly;
            else if (services.length && engines.growthPolicy.growthRideTurn(s, ridesOnly.some(function(r){
                var k = engines.inventory.catalogKind(r.rideType);
                return k && k.flat && engines.rideDemand.canAddRideType(k, s, budget, liveRides) && engines.rideDemand.repeatAllowed(k, s, budget, liveRides, inv);
            }))){
                // A missing shop is not allowed to monopolise every pass once the
                // park has an open attraction. Give an already available ride
                // its own pass; essentials return on the next placement turn.
                scoped = ridesOnly;
                services = [];
                state.trace.unshift('Foundation alternating ride turn: available attractions before further facilities');
            }else if (services.length && (s.rides > 0 || !ridesOnly.length) && state.noSiteRounds % 3 !== 2){
                scoped = scoped.filter(function(r){
                    return services.indexOf(r.rideType) >= 0;
                });
            }else if (s.openRides === 0 && map.rides.some(function(r){
                return r.classification === 'ride' && r.status === 'testing';
            }) && !services.length)scoped = [];
        }
        // Even when everything was already unlocked before the plugin first saw the park,
        // don't rank every tracked type at once. One preferred high-priority candidate
        // plus a rotating set keeps all admitted types reachable.
        var trackTypes = engines.rideCatalog.CATALOG.filter(function(k){
            return k.tracked && engines.rideDemand.catalogBuildable(k, budget, calendar) && engines.rideDemand.canAddRideType(k, s, budget, liveRides) && engines.rideDemand.repeatAllowed(k, s, budget, liveRides, inv) && scoped.some(function(r){
                return r.rideType === k.type;
            });
        });
        trackTypes.sort(function(a, b){
            var ac = rideCounts[a.type] || 0, bc = rideCounts[b.type] || 0, bp = engines.buildPriority.buildPriority(b, false), ap = engines.buildPriority.buildPriority(a, false);
            if (state.profile === 2){
                bp = engines.buildPriority.varietyPriority(b, bc, bp);
                ap = engines.buildPriority.varietyPriority(a, ac, ap);
            }
            return bp - ap || ac - bc || a.estimate - b.estimate || a.type - b.type;
        });
        var compactFoundation = foundation && needRide && scoped.some(function(r){
            return canBuildCompact({item:r});
        }) && state.noSiteRounds % 3 !== 2;
        if (compactFoundation)trackTypes = [];
        // Fair work scheduler: bounded mobile evaluation, never an eligibility
        // whitelist. Least-recently-considered types win before soft preferences;
        // each continuously eligible type is served within ceil(N / limit) passes.
        var limit = [1, 2, 3][state.profile], round = advance ? engines.inventory.catalogRound++:engines.inventory.catalogRound;
        trackTypes.sort(function(a, b){
            var aa = Object.prototype.hasOwnProperty.call(engines.inventory.catalogLastConsidered, a.type) ? engines.inventory.catalogLastConsidered[a.type]: - 1,
            bb = Object.prototype.hasOwnProperty.call(engines.inventory.catalogLastConsidered, b.type) ? engines.inventory.catalogLastConsidered[b.type]: - 1;
            return aa - bb || Number((rideCounts[a.type] || 0) > 0) - Number((rideCounts[b.type] || 0) > 0) ||
            Number(!engines.nativeCapabilities.nativeOwnFamily(a)) - Number(!engines.nativeCapabilities.nativeOwnFamily(b)) ||
            engines.buildPriority.buildPriority(b, false) - engines.buildPriority.buildPriority(a, false) || a.estimate - b.estimate || a.type - b.type;
        });
        trackTypes = trackTypes.slice(0, limit);
        if (advance && !deferConsideration)trackTypes.forEach(function(k){
            engines.inventory.catalogLastConsidered[k.type] = round;
        });
        var selected = {};
        trackTypes.forEach(function(k){
            selected[k.type] = true;
        });
        scoped = scoped.filter(function(r){
            var k = engines.inventory.catalogKind(r.rideType);
            return !k || !k.tracked || selected[k.type];
        });
        var waiting = records.length - allowed.length;
        var distinctTypes={},objects={},coasters={},derived=0;
        allowed.forEach(function(r){var i=r.item,k=engines.inventory.catalogKind(i.rideType);distinctTypes[i.rideType]=true;objects[i.object]=true;if(k&&k.cat==='rollercoaster')coasters[i.rideType]=true;if(i.derivedVariant)derived++;});
        engines.inventory.catalogNote = 'Catalog ' + (foundation ? 'FOUNDATION':'EXPANDING') + ' | '+Object.keys(distinctTypes).length+' types / '+Object.keys(objects).length+' objects | '+Object.keys(coasters).length+' coaster types | '+allowed.length+' pairs | '+derived+' derived variants | pending '+waiting;
        if (foundation && missing.length)engines.inventory.catalogNote += ' | basics ' + missing.length + ' remaining';
        if (engines.inventory.catalogStorageIssue)engines.inventory.catalogNote += ' | session only';
        state.trace.unshift(engines.inventory.catalogNote);
        state.trace.push('Catalog: '+trackTypes.map(function(k){return k.name+' #'+k.type;}).join(', ')+' | '+waiting+' pairs waiting');
        return {items:scoped, foundation:foundation, needRide:needRide, services:services, waiting:waiting};
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        stageCatalog: stageCatalog
    });
}
