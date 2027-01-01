/*
 * Autonomous Park AI v0.22.0 – construction/rideDemand
 * Owns ride demand responsibilities.
 * Explicit dependencies: circuitDesign, compactDesign, inventory, launchDesign, libraryJobs, nativeCapabilities, parkState, qualityMemory, rideCatalog, runtimeJobs, scenario, terrainDesign, trackGeometry, trackLibrary
 * Private variables and functions remain in this motor closure.
 */
function createRideDemandMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var BOAT_HIRE_PROBABILITY;

    function rideTypeCount(kind, rides){
        return rides.reduce(function(n, r){
            return n + (r.type === kind.type ? 1:0);
        }, 0);
    }

    function flatDemand(kind, rides, s){
        var same=rides.filter(function(r){return r.type===kind.type;});
        if(!same.length||same.some(function(r){return r.status!=='open';}))return false;
        var target=[12,9,6][state.profile], crowded=0, popular=0;
        same.forEach(function(r){
            var wait=(r.stations||[]).reduce(function(m,st){return Math.max(m, Number(st&&st.queueTime)||0);},0);
            if(wait>=target*(1+Math.max(0,same.length-1)*.12))crowded++;
            if(Number.isFinite(r.popularity)&&r.popularity>=Math.max(60,85-s.guests/150)&&Number.isFinite(r.profit)&&r.profit>0)popular++;
        });
        return crowded>=Math.ceil(same.length/2)||!s.noMoney&&popular===same.length;
    }

    function flexibleTrack(kind){
        return kind.tracked && (kind.cat === 'rollercoaster' || kind.cat === 'water');
    }

    function provenTrackDemand(kind,s,rides){return flexibleTrack(kind)&&flatDemand(kind,rides,s);}

    function rideTypeTarget(kind, s, budget, rides){
        var count=rideTypeCount(kind,rides);
        if(!kind.flat)return Math.max(1,Math.ceil(s.guests/250));
        if(!count)return 1;
        if(flatDemand(kind,rides,s))return count+1;
        // Coaster variety remains preferred; the second layout can be considered
        // in a growing park, but later repeats require measured demand.
        if(flexibleTrack(kind)&&engines.scenario.scenarioStrategy(s).investmentUrgent&&rides.some(function(r){return r.type===kind.type&&r.status==='open';}))return count+1;
        if(flexibleTrack(kind)&&count===1&&s.guests>=[450,300,150][state.profile]&&rides.some(function(r){return r.type===kind.type&&r.status==='open';}))return 2;
        return count;
    }

    function canAddRideType(kind, s, budget, rides){
        return !kind.flat || rideTypeCount(kind, rides) < rideTypeTarget(kind, s, budget, rides);
    }

    // Only eliminate a tracked type if even a minimal design estimate is unaffordable.
    // Actual design length, access, funding and native quotes are checked later.
    function planningBudgetEligible(k, budget){
        return !!(k && budget >= (k.tracked ? Math.ceil(k.estimate * 2 / (k.advanced ? 30:16)):k.estimate));
    }

    // 0.0000001%, one in one billion
    function boatHireChoice(random){
        return random() < BOAT_HIRE_PROBABILITY;
    }

    function boatHireAllowed(k){
        return !k || k.type !== 8 || state.boatPermit === true;
    }

    function catalogBuildable(k, budget, calendar){
        return !!(k && !k.nativeMechanismPending && boatHireAllowed(k) && !engines.qualityMemory.qualityHeld(k) && planningBudgetEligible(k, budget) && !(state.cooldown[k.type] > state.cycles) && (!k.tracked || state.legacyTracks && (!k.advanced || state.selfReview) && !(state.trackSource === 3 && (k.dynamicNative ? !engines.nativeCapabilities.nativeOwnFamily(k):k.importOnly && !engines.terrainDesign.terrainDesignAllowed(k)))) && (k.type !== 45 || state.atm));
    }

    // Remember genuine bounded searches, not merely catalog enumeration. The
    // evidence expires on a new build, settings change, budget increase or after
    // a bounded planning epoch. Newly unlocked types automatically enter the comparison.
    function noteAlternative(kind, s, budget, rides){
        if (flexibleTrack(kind))state.alternativeChecks[kind.type] = {cycle:state.cycles, count:rideTypeCount(kind, rides), budget:budget, source:state.trackSource, profile:state.profile};
    }

    function repeatAlternatives(kind, s, budget, rides, inventory){
        var count = rideTypeCount(kind, rides);
        if (!flexibleTrack(kind) || count < (kind.cat === 'rollercoaster' ? 1:2))return [];
        var researched = {};
        (inventory || []).forEach(function(r){
            if (r.type === 'ride')researched[r.rideType] = true;
        });
        return engines.rideCatalog.CATALOG.filter(function(k){
            if (k.type === kind.type || !flexibleTrack(k) || k.cat !== kind.cat || !researched[k.type] || !catalogBuildable(k, budget, {allowed:true}) || rideTypeCount(k, rides) >= count || !canAddRideType(k, s, budget, rides))return false;
            var checked = state.alternativeChecks[k.type];
            return !checked || checked.source !== state.trackSource || checked.profile !== state.profile || checked.count !== rideTypeCount(k, rides) || state.cycles - checked.cycle > 96 || budget > checked.budget * 1.25;
        });
    }

    function repeatAllowed(kind, s, budget, rides, inventory){
        return !repeatAlternatives(kind, s, budget, rides, inventory).length;
    }

    function liveTypeAllowed(kind, budget){
        if (!boatHireAllowed(kind) || engines.qualityMemory.qualityHeld(kind))return false;
        if (!kind.flat)return true;
        var rides = map.rides, s = {guests:park.guests, rides:rides.filter(function(r){
                return r.classification === 'ride';
            }).length, noMoney:park.getFlag('noMoney')};
        if (!canAddRideType(kind, s, budget, rides))return false;
        if (!flexibleTrack(kind) || rideTypeCount(kind, rides) < (kind.cat === 'rollercoaster' ? 1:2))return true;
        var inventory = engines.inventory.researchedRides(!engines.runtimeJobs.slicedRuntime);
        return !!inventory && repeatAllowed(kind, s, budget, rides, inventory);
    }

    function kindUnavailable(k){
        if (k.nativeMechanismPending)return true;
        if (!k.tracked)return false;
        if (!state.legacyTracks)return true;
        if (k.dynamicNative){
            var family = engines.nativeCapabilities.nativeOwnFamily(k);
            if (state.trackSource !== 1 && family && engines.trackGeometry.descriptor(1) && engines.trackGeometry.descriptor(0) && (family.circuit && engines.compactDesign.compactProceduralAllowed(k) || family.heartline && [4, 6, 9, 10, 12, 15, 197, 198, 199].every(function(t){
                return engines.nativeCapabilities.nativePieceAllowed(k, t, false);
            }) || family.launch.length && engines.launchDesign.launchAlternatives(k, 3).length))return false;
            if (state.trackSource !== 3 && (engines.trackLibrary.availableLibraryDesigns(k).length || engines.libraryJobs.libraryPending(k)))return false;
            return true;
        }
        if (engines.terrainDesign.terrainDesignAllowed(k) && engines.trackGeometry.descriptor(1) && engines.trackGeometry.descriptor(0) && engines.trackGeometry.descriptor(4) && engines.trackGeometry.descriptor(10))return false;
        return (k.importOnly || state.trackSource === 1) ? (state.trackSource === 3 || !engines.trackLibrary.availableLibraryDesigns(k).length):state.trackSource !== 3 && engines.trackLibrary.availableLibraryDesigns(k).length ? false:k.advanced ? !engines.circuitDesign.circuit(4, 7, 3, 0, 1, true):!engines.circuitDesign.circuit();
    }

    // Prefer coasters, but release the ordinary soft reservation after three unsuccessful searches.
    // Replacement debt remains visible but never reserves a calendar slot.
    function coasterPolicy(s, budget, inventory){
        var pending = state.coasterSlots.pending || 0;
        var rides = map.rides, nativeReady=state.legacyTracks && state.selfReview && typeof context.getTrackSegment==='function' && typeof map.getTrackIterator==='function';
        var candidates=nativeReady?engines.rideCatalog.CATALOG.filter(function(k){
            return k.cat==='rollercoaster'&&catalogBuildable(k,budget,{allowed:true})&&canAddRideType(k,s,budget,rides)&&repeatAllowed(k,s,budget,rides,inventory)&&inventory.some(function(r){return r.type==='ride'&&r.rideType===k.type;});
        }):[];
        var possible=candidates.some(function(k){return !kindUnavailable(k);});
        var other = state.coasterSlots.other[s.month] || 0;
        return {eligible:candidates.length>0,possible:possible, pending:pending, other:other, block:state.profile === 2 && !engines.scenario.guestPreference().gentle && possible && state.coasterSearchRounds < 3};
    }

    // A single lottery per construction planning decision; never reroll on a work slice or per layout.
    registerInitializer(194, function () {
        BOAT_HIRE_PROBABILITY = 1e-9;
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        boatHireAllowed: boatHireAllowed,
        boatHireChoice: boatHireChoice,
        canAddRideType: canAddRideType,
        catalogBuildable: catalogBuildable,
        coasterPolicy: coasterPolicy,
        flexibleTrack: flexibleTrack,
        kindUnavailable: kindUnavailable,
        liveTypeAllowed: liveTypeAllowed,
        noteAlternative: noteAlternative,
        planningBudgetEligible: planningBudgetEligible,
        repeatAllowed: repeatAllowed,
        rideTypeTarget: rideTypeTarget
    });
}
