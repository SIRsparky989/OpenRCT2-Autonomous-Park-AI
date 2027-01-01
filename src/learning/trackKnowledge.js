/*
 * Autonomous Park AI v0.22.0 – learning/trackKnowledge
 * Owns track knowledge responsibilities.
 * Explicit dependencies: courseQuality, physics, trackGeometry, trackLibrary
 * Private variables and functions remain in this motor closure.
 */
function createTrackKnowledgeMotor(engines, registerInitializer) {
    "use strict";

    // A soft design preference, not a hard cap: use source statistics and preserve
    // straight sections where energy or track character makes them useful.
    function knowledgeScore(pr, m, steps){
        var k = engines.trackLibrary.trackKnowledge(pr.type), score = 0, lifts = 0, groups = 0, prev = false, sb = 0;
        steps.forEach(function(t){
            if (t.lift){
                lifts++;
                if (!prev)groups++;
            }
            prev = !!t.lift;
            if (t.type === 38 || t.type === 39)sb++;
        });
        if (pr.type === 4)score += Math.min(m.peaks, 7) * 15 + Math.min(m.switches, 8) * 3 - Math.max(0, sb - 3) * 7;
        if (k){
            var target = Math.min(8, Math.max(2, Math.round(k.drops * .65)));
            score += Math.min(m.peaks, target) * 5 - Math.max(0, target - m.peaks) * 5;
            score -= Math.max(0, m.longest - Math.max(8, k.straight * 2 + 4)) * .8;
            score -= Math.max(0, lifts / Math.max(1, steps.length) - k.liftRatio - .08) * 60;
        }
        var ph = engines.physics.coasterPhysics({steps:steps});
        score -= Math.max(0, groups - 1) * 9 + (ph.wastedLift || 0) * 3 + (ph.fastStraight || 0) * .35;
        return score;
    }

    function characterScore(pr, m, steps){
        var c = engines.trackGeometry.trackCharacter(pr, steps), hairpins = steps.filter(function(t){
            return t.type === 50 || t.type === 51;
        }).length;
        var score = m.switches * 5 + m.crossings * 8 - Math.max(0, m.longest - (pr.large || pr.airtime ? 36:pr.mouse ? 6:20)) * (pr.mouse ? 5:1) + c.score;
        if (pr.airtime)score += m.peaks * (pr.type === 52 ? 18:12) + Math.min(m.banked, 10) * (pr.type === 92 ? 9:5);
        if (pr.type === 91)score += Math.min(14, m.longest) * 3;
        if (pr.type === 92)score += m.switches * 6 + m.crossings * 8;
        if (pr.mouse)score += hairpins * 11 + m.switches * 5 - m.banked * 20;
        if (pr.inversions)score += Math.min(m.banked, 10) * 6;
        if (pr.type === 2 || pr.type === 17)score += m.switches * 6 + m.peaks * 6;
        return score + knowledgeScore(pr, m, steps) + signatureCharacter(pr, steps, m);
    }

    // Type identity is a soft objective, not a mandatory size template.
    function signatureCharacter(pr, steps, m){
        var c = engines.courseQuality.courseStats(steps), height = c.maxDrop * .09375, di = m.diagonal || 0, loops = steps.filter(function(t){
            return t.type === 40 || t.type === 41 || t.type >= 183 && t.type <= 186 || t.type >= 271 && t.type <= 274;
        }).length, twists = steps.filter(function(t){
            return engines.trackGeometry.isCork(t.type) || t.type >= 52 && t.type <= 57 || t.type >= 275 && t.type <= 282;
        }).length;
        if ([17, 52, 99, 102].indexOf(pr.type) >= 0)return Math.min(8, c.drops) * 13 + Math.min(5, c.gravityRises) * 8 + Math.min(24, height) * 2.1 + Math.min(12, di) * 3 - Math.max(0, c.liftGroups - 1) * 23 - Math.max(0, c.flatRatio - .18) * 90 - Math.max(0, c.longestFlat - 8) * 4;
        if (pr.type === 90 || pr.type === 101)return Math.min(3, loops) * 24 + Math.min(4, twists) * 15 + Math.min(4, c.inversions) * 10;
        if (pr.vertical)return Math.min(45, height) * 2.5 + Math.min(3, loops) * 22 + Math.min(4, c.inversions) * 12;
        if (pr.inversions)return Math.min(3, loops) * 18 + Math.min(3, twists) * 9 + Math.min(25, height) * .8;
        return Math.min(10, di) * 2 + Math.min(5, c.drops) * 4;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        characterScore: characterScore,
        signatureCharacter: signatureCharacter
    });
}
