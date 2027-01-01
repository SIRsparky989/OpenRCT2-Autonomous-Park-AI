/*
 * Autonomous Park AI v0.22.0 – data/rideCatalog
 * Native ride catalog data; normalization is handled separately.
 * Explicit dependencies: none
 * Private variables and functions remain in this motor closure.
 */
function createRideCatalogMotor(engines, registerInitializer) {
    "use strict";

    var CATALOG;

    // Construction Planner: every new path has a destination; separate corridors unlock a validated future site.
    registerInitializer(148, function () {
        CATALOG = [
                {type:8,name:'Boat hire',piece:1001,flat:true,tracked:true,cat:'water',estimate:30000,advanced:true,importOnly:true},
                {type:18,name:'Chairlift',piece:1001,flat:true,tracked:true,cat:'transport',estimate:40000,advanced:true,importOnly:true},
                {type:42,name:'Reverse freefall coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:80000,advanced:true,importOnly:true},
                {type:43,name:'Lift',piece:1001,flat:true,tracked:true,cat:'transport',estimate:30000,advanced:true,importOnly:true},
                {type:56,name:'Multi-dimension coaster (alternate)',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:90000,advanced:true,importOnly:true},
                {type:58,name:'Flying coaster (alternate)',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:90000,advanced:true,importOnly:true},
                {type:64,name:'Lay-down coaster (alternate)',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:90000,advanced:true,importOnly:true},
                {type:67,name:'Mini golf',piece:1001,flat:true,tracked:true,cat:'gentle',estimate:25000,advanced:true,importOnly:true},
                {type:75,name:'Air-powered vertical coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:90000,advanced:true,importOnly:true},
                {type:78,name:'Submarine ride',piece:1001,flat:true,tracked:true,cat:'water',estimate:45000,advanced:true,importOnly:true},
                {type:86,name:'Inverted impulse coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:75000,advanced:true,importOnly:true},
                {type:93,name:'Monster trucks',piece:1001,flat:true,tracked:true,cat:'gentle',estimate:30000,advanced:true,importOnly:true},
                {type:94,name:'Spinning wild mouse',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:60000,advanced:true,importOnly:true},
                {type:95,name:'Classic mini coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:55000,advanced:true,nativeCompactOnly:true},
                {type:96,name:'Hybrid coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:100000,advanced:true,importOnly:true},
                {type:97,name:'Single rail coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:95000,advanced:true,importOnly:true},
                {type:98,name:'Alpine coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:65000,advanced:true,importOnly:true},
                {type:99,name:'Classic wooden coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:85000,advanced:true,importOnly:true},
                {type:100,name:'Classic stand-up coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:75000,advanced:true,importOnly:true},
                {type:101,name:'LSM launched coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:90000,advanced:true,importOnly:true},
                {type:102,name:'Classic wooden twister',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:85000,advanced:true,importOnly:true},
        
                {type:0,name:'Spiral roller coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:70000,advanced:true,importOnly:true},
                {type:1,name:'Stand-up roller coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:70000,advanced:true,importOnly:true},
                {type:5,name:'Miniature railway',piece:1001,flat:true,tracked:true,cat:'transport',estimate:25000,advanced:true,importOnly:true},
                {type:6,name:'Monorail',piece:1001,flat:true,tracked:true,cat:'transport',estimate:30000,advanced:true,importOnly:true},
                {type:7,name:'Mini suspended coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:50000,advanced:true,importOnly:true},
                {type:9,name:'Wooden wild mouse',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:45000,advanced:true,importOnly:true},
                {type:10,name:'Steeplechase',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:45000,advanced:true,importOnly:true},
                {type:13,name:'Bobsleigh coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:60000,advanced:true,importOnly:true},
                {type:16,name:'Dinghy slide',piece:1001,flat:true,tracked:true,cat:'water',estimate:35000,advanced:true,importOnly:true},
                {type:22,name:'Go karts',piece:1001,flat:true,tracked:true,cat:'thrill',estimate:35000,advanced:true,importOnly:true},
                {type:24,name:'River rapids',piece:1001,flat:true,tracked:true,cat:'water',estimate:45000,advanced:true,importOnly:true},
                {type:53,name:'Side friction coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:45000,advanced:true,importOnly:true},
                {type:55,name:'Multi-dimension coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:90000,advanced:true,importOnly:true},
                {type:57,name:'Flying coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:90000,advanced:true,importOnly:true},
                {type:59,name:'Virginia reel',piece:1001,flat:true,tracked:true,cat:'gentle',estimate:25000,advanced:true,importOnly:true},
                {type:60,name:'Splash boats',piece:1001,flat:true,tracked:true,cat:'water',estimate:45000,advanced:true,importOnly:true},
                {type:62,name:'Lay-down coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:90000,advanced:true,importOnly:true},
                {type:63,name:'Suspended monorail',piece:1001,flat:true,tracked:true,cat:'transport',estimate:35000,advanced:true,importOnly:true},
                {type:65,name:'Reverser coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:55000,advanced:true,importOnly:true},
                {type:66,name:'Heartline twister',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:65000,advanced:true,importOnly:true},
                {type:72,name:'Monorail cycles',piece:1001,flat:true,tracked:true,cat:'gentle',estimate:25000,advanced:true,importOnly:true},
                {type:73,name:'Compact inverted coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:70000,advanced:true,importOnly:true},
                {type:74,name:'Water coaster',piece:1001,flat:true,tracked:true,cat:'water',estimate:60000,advanced:true,importOnly:true},
                {type:76,name:'Inverted hairpin coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:50000,advanced:true,importOnly:true},
                {type:79,name:'River rafts',piece:1001,flat:true,tracked:true,cat:'water',estimate:30000,advanced:true,importOnly:true},
                {type:87,name:'Mini roller coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:50000,advanced:true,importOnly:true},
                {type:88,name:'Mine ride',piece:1001,flat:true,tracked:true,cat:'gentle',estimate:35000,advanced:true,importOnly:true},
                {type:90,name:'LIM launched coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:75000,advanced:true,importOnly:true},
                {type:3,name:'Inverted roller coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:90000,advanced:true,freeOnly:true},
                {type:2,name:'Suspended swinging coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:70000,advanced:true,freeOnly:true},
                {type:54,name:'Steel wild mouse',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:45000,advanced:true,freeOnly:true},
                {type:91,name:'Hypercoaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:100000,advanced:true,freeOnly:true},
                {type:92,name:'Hyper twister',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:110000,advanced:true,freeOnly:true},
                {type:44,name:'Vertical drop coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:100000,advanced:true,freeOnly:true},
        
                {type:15,name:'Looping roller coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:65000,advanced:true},
                {type:17,name:'Mine train coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:70000,advanced:true},
                {type:19,name:'Corkscrew roller coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:75000,advanced:true},
                {type:51,name:'Twister roller coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:85000,advanced:true},
                {type:68,name:'Giga coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:100000,advanced:true},
                {type:4,name:'Junior roller coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:55000,advanced:true},
                {type:52,name:'Wooden roller coaster',piece:1001,flat:true,tracked:true,cat:'rollercoaster',estimate:85000,advanced:true},
                {type:23,name:'Log flume',piece:1001,flat:true,tracked:true,cat:'water',estimate:45000,advanced:true}, {type:11,name:'Car ride',piece:1001,flat:true,tracked:true,cat:'gentle',estimate:16000},
                {type:50,name:'Ghost train',piece:1001,flat:true,tracked:true,cat:'gentle',estimate:18000},
                {type:61,name:'Mini helicopters',piece:1001,flat:true,tracked:true,cat:'gentle',estimate:16000}, {type:33,name:'Merry-go-round',piece:266,flat:true,cat:'gentle',estimate:8000},
                {type:46,name:'Twist',piece:266,flat:true,cat:'thrill',estimate:10000},
                {type:47,name:'Haunted house',piece:266,flat:true,cat:'gentle',estimate:10000},
                {type:49,name:'Circus',piece:266,flat:true,cat:'gentle',estimate:12000},
                {type:21,name:'Spiral slide',piece:258,flat:true,cat:'gentle',estimate:5500},
                {type:25,name:'Dodgems',piece:259,flat:true,cat:'gentle',estimate:11000},
                {type:26,name:'Swinging ship',piece:261,flat:true,cat:'thrill',estimate:8000},
                {type:27,name:'Swinging inverter ship',piece:263,flat:true,cat:'thrill',estimate:9000},
                {type:37,name:'Ferris wheel',piece:265,flat:true,cat:'gentle',estimate:6000},
                {type:38,name:'Motion simulator',piece:258,flat:true,cat:'thrill',estimate:6500},
                {type:39,name:'3D cinema',piece:266,flat:true,cat:'thrill',estimate:8000},
                {type:40,name:'Top spin',piece:266,flat:true,cat:'thrill',estimate:10000},
                {type:41,name:'Space rings',piece:266,flat:true,cat:'gentle',estimate:4500},
                {type:70,name:'Flying saucers',piece:259,flat:true,cat:'gentle',estimate:15000},
                {type:71,name:'Crooked house',piece:266,flat:true,cat:'gentle',estimate:5000},
                {type:77,name:'Magic carpet',piece:257,flat:true,cat:'thrill',estimate:6500},
                {type:81,name:'Enterprise',piece:259,flat:true,cat:'thrill',estimate:11000},
                {type:45,name:'Cash machine',piece:262,cat:'shop',estimate:4000}, {type:48,name:'First aid',piece:262,cat:'shop',estimate:4500},
                {type:30,name:'Drink stall',piece:262,cat:'shop',estimate:4000}, {type:28,name:'Food stall',piece:262,cat:'shop',estimate:4000}, {type:36,name:'Toilets',piece:262,cat:'shop',estimate:4000},
                {type:32,name:'Shop',piece:262,cat:'shop',estimate:4000}, {type:35,name:'Information kiosk',piece:264,cat:'shop',estimate:4000} ];
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        get CATALOG() { return CATALOG; }
    });
}
