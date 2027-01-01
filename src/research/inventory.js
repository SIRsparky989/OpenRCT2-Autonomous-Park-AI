/*
 * Autonomous Park AI v0.22.0 – research/inventory
 * Owns inventory responsibilities.
 * Explicit dependencies: lifecycle, nativeDescriptors, nativeObjects, rideCatalog, runtimeJobs
 * Private variables and functions remain in this motor closure.
 */
function createInventoryMotor(engines, registerInitializer) {
    "use strict";

    var CATALOG_STORE;
    var catalogState;
    var catalogInventory;
    var catalogNote;
    var catalogRound;
    var catalogStorageIssue;
    var catalogLastConsidered;
    var ESSENTIALS;
    var catalogByType;
    var researchCache;
    var researchPending;
    var rideObjectCache;
    var rideObjectTick;
    var rideObjectGetter;

    // Native research getters materialise every ride AND scenery research item. Cache the
    // ride-only projection; one native transfer, not one for every candidate/vehicle.
    function invalidateInventory(){
        researchCache = null;
        researchPending = null;
        rideObjectCache = null;
        rideObjectTick = - 1;
    }

    function researchKey(){
        var r = park.research, it = r && r.lastResearchedItem;
        return r ? (r.stage + ':' + (it ? it.type + ':' + it.rideType + ':' + it.object:'')):'';
    }

    function researchedRides(force){
        var now = date.ticksElapsed, key = researchKey();
        if (!force && researchCache && now >= researchCache.tick && now - researchCache.tick < 128 && researchCache.key === key)return researchCache.items;
        var inv = park.research && park.research.inventedItems;
        if (!Array.isArray(inv))return null;
        var raw = inv.filter(function(r){
            return r && r.type === 'ride' && Number.isInteger(r.rideType) && Number.isInteger(r.object);
        });
        // The native New Ride menu iterates the loaded ride entries for EVERY
        // supported ride type, then checks whether the entry (object) is invented.
        // ResearchItem.rideType alone is not the complete buildable type list.
        var idx=rideObjectsIndex(),items=[],seen={},rawPairs={};
        raw.forEach(function(r){rawPairs[r.rideType+':'+r.object]=true;});
        function add(r,type,expanded){
            var pair=type+':'+r.object;
            if(seen[pair])return;
            seen[pair]=true;
            var k=catalogKind(type);
            items.push({type:'ride',rideType:type,object:r.object,category:k?k.cat:r.category,
                researchRideType:r.rideType,derivedVariant:expanded&&!rawPairs[pair]});
        }
        // Prefer an explicitly researched pair when it is also encountered as
        // an implied variant of another record. Never invent an unresearched object.
        raw.forEach(function(r){
            var supported=idx.types[r.object];
            if(!supported||!supported.length||supported.indexOf(r.rideType)>=0)add(r,r.rideType,false);
        });
        raw.forEach(function(r){
            (idx.types[r.object]||[]).forEach(function(type){
                var cap=engines.nativeDescriptors.NATIVE_CAPABILITIES.rides[type];
                // Internal painter/orientation-only aliases are not separate
                // New Ride menu entries. Unknown types stay visible in the audit.
                if(cap&&cap.c==='none')return;
                add(r,type,true);
            });
        });
        researchCache = {tick:now, key:key, items:items, raw:raw};
        return items;
    }

    function rawResearchRides(){
        if(!researchedRides(false))return [];
        return researchCache&&researchCache.raw?researchCache.raw.slice():[];
    }

    function pendingResearch(){
        var r = park.research;
        if (!r)return null;
        if (r.stage === 'finished_all')return [];
        var now = date.ticksElapsed, key = researchKey();
        if (engines.runtimeJobs.slicedRuntime && researchPending && now >= researchPending.tick && now - researchPending.tick < 128 && researchPending.key === key)return researchPending.items;
        var items = r.uninventedItems;
        if (!Array.isArray(items))return null;
        researchPending = {tick:now, key:key, items:items};
        return items;
    }

    function rideObjectsIndex(){
        var now = date.ticksElapsed, getter = typeof objectManager !== 'undefined' ? objectManager.getAllObjects:context.getAllObjects;
        if (rideObjectCache && now >= rideObjectTick && now - rideObjectTick < 128 && getter === rideObjectGetter)return rideObjectCache;
        var idx = {slots:{}, keys:{}, types:{}};
        try{
            engines.nativeObjects.objects('ride').forEach(function(o){
                if (!o || typeof o.index !== 'number')return;
                var id = String(o.identifier || '').trim().toLowerCase(), legacy = String(o.legacyIdentifier || '').trim().toLowerCase();
                idx.slots[o.index] = id || legacy;
                if(Array.isArray(o.rideType))idx.types[o.index]=o.rideType.filter(function(t){return Number.isInteger(t)&&t>=0&&t<255;});
                [id, legacy].forEach(function(k, i){
                    if (k && (!i || k !== id))(idx.keys[k] || (idx.keys[k] = [])).push(o);
                });
            });
        }catch (e){
        }
        rideObjectCache = idx;
        rideObjectTick = now;
        rideObjectGetter = getter;
        return idx;
    }

    function catalogRecords(inv){
        var ids = rideObjectsIndex().slots;
        return inv.filter(function(r){
            return r && r.type === 'ride' && typeof r.rideType === 'number' && typeof r.object === 'number';
        }).map(function(r){
            return {item:r, key:r.rideType + ':' + (ids[r.object] ? 'id:' + ids[r.object]:'slot:' + r.object), slot:r.rideType + ':slot:' + r.object};
        });
    }

    function saveCatalog(){
        if (!catalogState || !engines.lifecycle.supported())return;
        if (typeof context.getParkStorage !== 'function'){
            catalogStorageIssue = true;
            return;
        }
        try{
            context.getParkStorage('Autonomous Park AI').set(CATALOG_STORE, catalogState);
            catalogStorageIssue = false;
        }catch (e){
            catalogStorageIssue = true;
        }
    }

    function ensureCatalog(force){
        if (catalogState || !engines.lifecycle.supported())return;
        try{
            var stored = null;
            try{
                if (typeof context.getParkStorage === 'function')stored = context.getParkStorage('Autonomous Park AI').get(CATALOG_STORE); else catalogStorageIssue = true;
            }catch (e){
                catalogStorageIssue = true;
            }
            if (stored && stored.schema === 1 && stored.base && stored.admitted && typeof stored.base === 'object' && typeof stored.admitted === 'object'){
                catalogState = stored;
                catalogNote = 'Catalog: restored first-observed scenario inventory';
                return;
            }
            var inv = researchedRides(true);
            if (!inv)return;
            var records = catalogRecords(inv);
            if (!force && !records.length)return;
            catalogState = {schema:1, base:{}, admitted:{}, ready:false, source:'first-observed', month:date.monthsElapsed};
            records.forEach(function(r){
                catalogState.base[r.key] = true;
            });
            saveCatalog();
            catalogNote = 'Catalog: ' + records.length + ' starting ride objects captured';
        }catch (e){
            catalogNote = 'Catalog: initial snapshot unavailable; retrying';
        }
    }

    function constructionInventory(){
        return catalogInventory === null ? (researchedRides(!engines.runtimeJobs.slicedRuntime) || []):catalogInventory;
    }

    function catalogKind(type){
        return catalogByType[type];
    }

    // Staged ride catalog. This observes the scenario's FIRST available ride objects,
    // before normal research or player unlocks. It never changes native research.
    registerInitializer(162, function () {
        CATALOG_STORE = 'autonomousParkAI.catalog.v1';
    });

    registerInitializer(163, function () {
        catalogState = null;
    });

    registerInitializer(164, function () {
        catalogInventory = null;
    });

    registerInitializer(165, function () {
        catalogNote = 'Catalog: waiting for park load';
    });

    registerInitializer(166, function () {
        catalogRound = 0;
    });

    registerInitializer(167, function () {
        catalogStorageIssue = false;
    });

    registerInitializer(168, function () {
        catalogLastConsidered = {};
    });

    registerInitializer(169, function () {
        ESSENTIALS = [28,30,36];
    });

    // food, drinks, toilets
    registerInitializer(170, function () {
        catalogByType = {};
    });

    registerInitializer(171, function () {
        researchCache = null;
    });

    registerInitializer(172, function () {
        researchPending = null;
    });

    registerInitializer(173, function () {
        rideObjectCache = null;
    });

    registerInitializer(174, function () {
        rideObjectTick = -1;
    });

    registerInitializer(175, function () {
        rideObjectGetter = null;
    });

    registerInitializer(176, function () {
        engines.rideCatalog.CATALOG.forEach(function(k){
            catalogByType[k.type] = k;
        });
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        get catalogByType() { return catalogByType; },
        get catalogInventory() { return catalogInventory; },
        set catalogInventory(value) { catalogInventory = value; },
        catalogKind: catalogKind,
        get catalogLastConsidered() { return catalogLastConsidered; },
        set catalogLastConsidered(value) { catalogLastConsidered = value; },
        get catalogNote() { return catalogNote; },
        set catalogNote(value) { catalogNote = value; },
        catalogRecords: catalogRecords,
        get catalogRound() { return catalogRound; },
        set catalogRound(value) { catalogRound = value; },
        get catalogState() { return catalogState; },
        set catalogState(value) { catalogState = value; },
        get catalogStorageIssue() { return catalogStorageIssue; },
        set catalogStorageIssue(value) { catalogStorageIssue = value; },
        constructionInventory: constructionInventory,
        ensureCatalog: ensureCatalog,
        get ESSENTIALS() { return ESSENTIALS; },
        invalidateInventory: invalidateInventory,
        pendingResearch: pendingResearch,
        researchedRides: researchedRides,
        rawResearchRides:rawResearchRides,
        rideObjectsIndex: rideObjectsIndex,
        saveCatalog: saveCatalog
    });
}
