/*
 * Autonomous Park AI v0.22.0 – research/nativeCapabilities
 * Owns native capabilities responsibilities.
 * Explicit dependencies: nativeDescriptors, trackGeometry
 * Private variables and functions remain in this motor closure.
 */
function createNativeCapabilitiesMotor(engines, registerInitializer) {
    "use strict";

    var capabilityCache;
    var nativeGroupIds;

    function nativeCapability(type){
        if (Object.prototype.hasOwnProperty.call(capabilityCache, type))return capabilityCache[type];
        var r = engines.nativeDescriptors.NATIVE_CAPABILITIES.rides[type];
        if (!r)return capabilityCache[type] = null;
        var groups = {};
        r.g.forEach(function(g){
            groups[engines.nativeDescriptors.NATIVE_CAPABILITIES.groups[g]] = true;
        });
        // Alternate/inverted painter states are not interchangeable. The native
        // import executor retains its original inversion flags; ordinary generated
        // layouts use only the regular state. Never treat a union as universally legal.
        var normal = !!r.g.length, orientation = r.i.length > 0 || r.c === 'none';
        var curve = groups.curveVerySmall || groups.curveSmall || groups.curve;
        var slopes = groups.slope && groups.straight && groups.stationEnd;
        var lift = Object.keys(groups).some(function(g){
            return /^liftHill/.test(g);
        });
        var modes = r.m.slice(), circuit = modes.indexOf(1) >= 0 || modes.indexOf(34) >= 0,
        launch = modes.filter(function(m){
            return [2, 3, 23, 35, 36].indexOf(m) >= 0;
        });
        var inv = Object.keys(groups).some(function(g){
            return /loop|corkscrew|roll|twist|zerog/i.test(g) && !/flatRollBanking|slopeRollBanking|banked|unbanked/i.test(g);
        });
        return capabilityCache[type] = {type:type, raw:r, groups:groups, normal:normal, orientation:orientation,
            curve:!!curve, slopes:!!slopes, lift:lift, circuit:!!(normal && !orientation && curve && slopes && lift && circuit),
            heartline:!!(normal && !orientation && groups.heartlineRoll && groups.heartlineTransfer && slopes && lift && circuit),
            launch:orientation ? []:launch, modeList:modes, bank:!!groups.flatRollBanking,
            sbend:!!groups.sBend, tight:!!groups.curveVerySmall, wide:!!(groups.curveSmall || groups.curve),
            vertical:!!groups.slopeVertical, steep:!!(groups.slopeSteepUp && groups.slopeSteepDown),
            inversions:inv, cork:!!(groups.corkscrew || groups.corkscrewLarge), support:r.h};
    }

    function nativePieceGroups(t){
        var name = engines.nativeDescriptors.NATIVE_CAPABILITIES.groups[engines.nativeDescriptors.NATIVE_CAPABILITIES.pieces[t]];
        // The native legacy descriptor's "flat" placeholder is not a permission.
        // Derive only known geometric families; leave covered and unknown
        // variants to exact native imported designs rather than guessing.
        if (name === 'flat'){
            if (t >= 126 && t <= 131)return ['slopeVertical'];
            if (t >= 133 && t <= 136)return ['curveLarge'];
            if (t >= 137 && t <= 140)return ['curveLarge', 'flatRollBanking'];
            if (t === 141)return ['straight'];
            if (t >= 158 && t <= 171)return t >= 162 && t <= 169 ? ['diagSlope', 'flatRollBanking']:['flatRollBanking'];
            if (t >= 178 && t <= 181)return ['slopeCurveBanked'];
            return [];
        }
        return name ? [name]:[];
    }

    function nativePieceAllowed(kind, t, chain){
        var cap = nativeCapability(kind.type), d = engines.trackGeometry.descriptor(t);
        if (!cap || !d || cap.orientation)return false;
        var groups = nativePieceGroups(t);
        if (!groups.length || !groups.every(function(g){
            return !!cap.groups[g];
        }))return false;
        if (chain && (!cap.lift || !engines.nativeDescriptors.NATIVE_CAPABILITIES.chain[t] || d.allowsChainLift === false))return false;
        if (chain && [5, 7, 8, 62, 63].indexOf(t) >= 0 && !cap.groups.liftHillSteep)return false;
        return true;
    }

    function nativeMacroAllowed(kind, m){
        return !!m && m.seq.every(function(t, i){
            return nativePieceAllowed(kind, t, m.lifts.indexOf(i) >= 0);
        });
    }

    function nativeDesignAllowed(kind, d){
        if (!d || !d.steps)return false;
        // Exact prebuilt layouts retain their original track, flags and engine
        // mode. Native query/execute is still authoritative for compatibility.
        if (d.library || d.nativeImport)return true;
        var c = nativeCapability(kind.type);
        if (!c)return false;
        if (d.operatingMode != null && c.modeList.indexOf(d.operatingMode) < 0)return false;
        if (!d.openTrack && kind.cat === 'rollercoaster' && c.modeList.indexOf(1) < 0 && c.modeList.indexOf(34) < 0)return false;
        return d.steps.every(function(t){
            return nativePieceAllowed(kind, t.type, !!t.lift);
        });
    }

    function nativeTurns(kind, tight){
        var c = nativeCapability(kind.type), pairs = tight ? [[50, 51], [42, 43], [16, 17]]:[[42, 43], [16, 17], [50, 51]];
        return c && pairs.find(function(pair){
            return pair.every(function(t){
                return nativePieceAllowed(kind, t, false);
            });
        }) || null;
    }

    function nativeOwnFamily(kind){
        var c = kind && nativeCapability(kind.type);
        return c && (!c.orientation) && (c.circuit || c.heartline || c.launch.length > 0) ? c:null;
    }

    registerInitializer(150, function () {
        capabilityCache = {};
    });

    registerInitializer(151, function () {
        nativeGroupIds = {};
    });

    registerInitializer(152, function () {
        engines.nativeDescriptors.NATIVE_CAPABILITIES.groups.forEach(function(g, i){
            nativeGroupIds[g] = i;
        });
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        nativeCapability: nativeCapability,
        nativeDesignAllowed: nativeDesignAllowed,
        nativeMacroAllowed: nativeMacroAllowed,
        nativeOwnFamily: nativeOwnFamily,
        nativePieceAllowed: nativePieceAllowed,
        nativePieceGroups: nativePieceGroups,
        nativeTurns: nativeTurns
    });
}
