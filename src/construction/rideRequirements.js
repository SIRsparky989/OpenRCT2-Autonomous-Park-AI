/* Design guidance: Marcel Vos (LordMarcel), RCT2 minimum stats and excitement guide.
 * https://www.reddit.com/r/LordMarcel/comments/78maqk/rct2_table_with_the_minimum_stat_requirements_for/
 * https://www.reddit.com/r/rct/comments/79v8e2/a_comprehensive_guide_to_the_excitement_rating_on/
 * Existing type-specific requirement data adapted from t-milan/OpenRCT2-Ride-Stat-Requirements.
MIT License

Copyright (c) 2023

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
function createRideRequirementsMotor(engines,registerInitializer){
    "use strict";
    var state,last=[];
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    var rules={
  "0": {
    "highest_drop_height": "9",
    "number_of_drops": "2",
    "max_speed": "36",
    "max_negative_g": "0.40"
  },
  "1": {
    "highest_drop_height": "9",
    "max_speed": "36",
    "max_negative_g": "0.50"
  },
  "2": {
    "highest_drop_height": "6",
    "max_speed": "42",
    "ride_length": "370",
    "max_negative_g": "0.60",
    "max_lateral_g": "1.50"
  },
  "3": {
    "highest_drop_height": "9*",
    "max_speed": "36",
    "max_negative_g": "0.30*",
    "optional_inversion": true
  },
  "4": {
    "highest_drop_height": "4",
    "number_of_drops": "1",
    "max_speed": "25"
  },
  "5": {
    "ride_length": "200",
    "unsheltered_track": "50"
  },
  "6": {
    "ride_length": "170",
    "unsheltered_track": "50"
  },
  "7": {
    "highest_drop_height": "4",
    "max_speed": "28",
    "ride_length": "200",
    "max_lateral_g": "1.30"
  },
  "9": {
    "highest_drop_height": "6",
    "number_of_drops": "3",
    "max_speed": "25",
    "ride_length": "170",
    "max_negative_g": "0.10",
    "max_lateral_g": "1.50"
  },
  "10": {
    "highest_drop_height": "3",
    "number_of_drops": "2",
    "max_speed": "28",
    "ride_length": "240",
    "max_negative_g": "0.50"
  },
  "11": {
    "ride_length": "200"
  },
  "13": {
    "max_speed": "42",
    "ride_length": "370",
    "max_lateral_g": "1.20"
  },
  "14": {
    "unsheltered_track": "37.5"
  },
  "15": {
    "highest_drop_height": "10*",
    "number_of_drops": "2*",
    "max_speed": "36",
    "max_negative_g": "0.10*",
    "optional_inversion": true
  },
  "16": {
    "highest_drop_height": "9",
    "max_speed": "25",
    "ride_length": "140"
  },
  "17": {
    "highest_drop_height": "6",
    "number_of_drops": "2",
    "max_speed": "36",
    "ride_length": "370",
    "max_negative_g": "0.10"
  },
  "18": {
    "ride_length": "150",
    "number_of_stations": "2",
    "unsheltered_track": "50"
  },
  "19": {
    "highest_drop_height": "9*",
    "number_of_drops": "2*",
    "max_speed": "36",
    "max_negative_g": "0.40*",
    "optional_inversion": true
  },
  "22": {
    "unsheltered_track": "25"
  },
  "23": {
    "highest_drop_height": "4"
  },
  "24": {
    "highest_drop_height": "1",
    "ride_length": "200"
  },
  "42": {
    "highest_drop_height": "25"
  },
  "43": {
    "unsheltered_track": "37.5"
  },
  "44": {
    "highest_drop_height": "15",
    "number_of_drops": "1",
    "max_speed": "36",
    "max_negative_g": "0.10"
  },
  "50": {
    "ride_length": "180"
  },
  "51": {
    "highest_drop_height": "9*",
    "number_of_drops": "2*",
    "max_speed": "36",
    "max_negative_g": "0.40*",
    "optional_inversion": true
  },
  "52": {
    "highest_drop_height": "9",
    "number_of_drops": "2",
    "max_speed": "36",
    "ride_length": "370",
    "max_negative_g": "0.10"
  },
  "53": {
    "highest_drop_height": "4",
    "number_of_drops": "2",
    "max_speed": "18",
    "ride_length": "250"
  },
  "54": {
    "highest_drop_height": "4",
    "number_of_drops": "2",
    "max_speed": "25",
    "ride_length": "170",
    "max_lateral_g": "1.50"
  },
  "55": {
    "number_of_drops": "2*",
    "max_speed": "36",
    "max_negative_g": "0.40*",
    "inversion": "1",
    "optional_inversion": true
  },
  "57": {
    "number_of_drops": "2*",
    "max_speed": "36",
    "max_negative_g": "0.40*",
    "inversion": "1",
    "optional_inversion": true
  },
  "59": {
    "number_of_drops": "2",
    "ride_length": "210"
  },
  "60": {
    "highest_drop_height": "4"
  },
  "61": {
    "ride_length": "160"
  },
  "62": {
    "number_of_drops": "2*",
    "max_speed": "36",
    "max_negative_g": "0.40*",
    "inversion": "1",
    "optional_inversion": true
  },
  "63": {
    "ride_length": "170",
    "unsheltered_track": "50"
  },
  "65": {
    "number_of_drops": "2",
    "ride_length": "200",
    "reverser_track_piece": "1"
  },
  "66": {
    "number_of_drops": "1",
    "inversion": "1"
  },
  "67": {
    "number_of_holes": "1"
  },
  "68": {
    "highest_drop_height": "12",
    "number_of_drops": "2",
    "max_speed": "36",
    "max_negative_g": "0.40"
  },
  "72": {
    "ride_length": "140"
  },
  "73": {
    "highest_drop_height": "9*",
    "max_speed": "36",
    "max_negative_g": "0.30*",
    "optional_inversion": true
  },
  "74": {
    "highest_drop_height": "6",
    "number_of_drops": "1",
    "max_speed": "25",
    "water_track_piece": "1"
  },
  "75": {
    "highest_drop_height": "25"
  },
  "76": {
    "highest_drop_height": "6",
    "number_of_drops": "3",
    "max_speed": "25",
    "ride_length": "170",
    "max_negative_g": "0.10",
    "max_lateral_g": "1.50"
  },
  "86": {
    "highest_drop_height": "15",
    "max_speed": "36"
  },
  "87": {
    "highest_drop_height": "9",
    "number_of_drops": "2",
    "max_speed": "25",
    "max_negative_g": "0.50"
  },
  "88": {
    "ride_length": "270"
  },
  "90": {
    "highest_drop_height": "7*",
    "number_of_drops": "2*",
    "max_speed": "36",
    "max_negative_g": "0.10*",
    "optional_inversion": true
  },
  "91": {
    "highest_drop_height": "9*",
    "number_of_drops": "2*",
    "max_speed": "36",
    "max_negative_g": "0.40*",
    "optional_inversion": true
  },
  "92": {
    "highest_drop_height": "9*",
    "number_of_drops": "2*",
    "max_speed": "36",
    "max_negative_g": "0.40*",
    "optional_inversion": true
  },
  "93": {
    "ride_length": "200"
  },
  "94": {
    "highest_drop_height": "4",
    "number_of_drops": "2",
    "max_speed": "25",
    "ride_length": "170",
    "max_lateral_g": "1.50"
  },
  "95": {
    "highest_drop_height": "4",
    "max_speed": "25",
    "number_of_drops": "2"
  },
  "96": {
    "highest_drop_height": "10",
    "number_of_drops": "2",
    "max_speed": "36",
    "max_negative_g": "0.40"
  },
  "97": {
    "highest_drop_height": "10",
    "number_of_drops": "2",
    "max_speed": "36",
    "max_negative_g": "0.40"
  },
  "98": {
    "max_speed": "18",
    "ride_length": "370"
  },
  "99": {
    "highest_drop_height": "9",
    "number_of_drops": "2",
    "max_speed": "36",
    "ride_length": "370",
    "max_negative_g": "0.10"
  },
  "100": {
    "highest_drop_height": "9",
    "max_speed": "36",
    "max_negative_g": "0.50"
  },
  "101": {
    "highest_drop_height": "7",
    "number_of_drops": "2",
    "max_speed": "36",
    "max_negative_g": "0.10"
  },
  "102": {
    "highest_drop_height": "9",
    "number_of_drops": "2",
    "max_speed": "36",
    "ride_length": "370",
    "max_negative_g": "0.10"
  }
};
    function targets(type){
        var r=rules[type]||{};
        function n(k){return typeof r[k]==='string'&&Number.isFinite(parseFloat(r[k]))?parseFloat(r[k]):0;}
        return {drop:n('highest_drop_height'),drops:n('number_of_drops'),length:n('ride_length'),speed:n('max_speed'),inversions:n('inversion'),conditionalDrop:typeof r.highest_drop_height==='string'&&r.highest_drop_height.indexOf('*')>=0};
    }
    // Approximate native ride length: normalise the exposed rough segment length
    // to a flat segment (~4.25m in ride-length statistics). Unknown API data
    // remains unknown; this is only an ordering hint, never a build veto.
    function approxLength(d){
        if(!d||!d.steps||d.openTrack)return null;
        var flat=engines.trackGeometry.descriptor(0),scale=flat&&flat.length;
        if(!Number.isFinite(scale)||scale<=0)return null;
        var units=0;
        for(var i=0;i<d.steps.length;i++){
            var seg=engines.trackGeometry.descriptor(d.steps[i].type);
            if(!seg||!Number.isFinite(seg.length)||seg.length<=0)return null;
            units+=seg.length/scale;
        }
        return units*4.25;
    }
    // Native rating requirements are penalty thresholds, NOT safety limits.
    function assess(type,d,r){
        if(!state.rideStatRequirements)return [];
        var rule=rules[type]||{},stats=d&&d.steps&&!d.openTrack?engines.courseQuality.courseStats(d.steps):null;
        var measured=r&&engines.nativeTrackReader.freshMeasurement(r), inv=measured&&Number.isFinite(r.inversions)?r.inversions:stats&&!stats.missing?stats.inversions:null;
        function val(name){
            if(measured){
                var fields={highest_drop_height:['highestDropHeight',.75],number_of_drops:['numDrops',1],max_speed:['maxSpeed',1.609344],ride_length:['rideLength',1],max_negative_g:['maxNegativeVerticalGs',1],max_lateral_g:['maxLateralGs',1],inversion:['inversions',1]};
                var f=fields[name];if(f&&Number.isFinite(r[f[0]])&&!(name==='ride_length'&&Array.isArray(r.stations)&&r.stations.filter(function(s){return s&&s.start&&s.length>0;}).length>1))return {actual:Math.abs(r[f[0]])*f[1],state:'measured'};
                if(name==='number_of_stations'&&Array.isArray(r.stations))return {actual:r.stations.filter(function(s){return s&&s.start&&s.length>0;}).length,state:'measured'};
            }
            if(stats&&!stats.missing){
                if(name==='number_of_drops')return {actual:stats.drops,state:'estimated'};
                if(name==='highest_drop_height')return {actual:stats.maxDrop*.09375,state:'estimated'};
                if(name==='inversion'&&Number.isFinite(inv))return {actual:inv,state:'estimated'};
                if(name==='ride_length'){var length=approxLength(d);if(length!==null)return {actual:length,state:'estimated'};}
                if(name==='max_speed'&&d.physics&&d.physics.ok&&Number.isFinite(d.physics.maxSpeedKmh))return {actual:d.physics.maxSpeedKmh,state:'estimated'};
            }
            return {actual:null,state:'unknown'};
        }
        return Object.keys(rule).filter(function(k){return typeof rule[k]==='string'&&Number.isFinite(parseFloat(rule[k]));}).map(function(k){
            var v=val(k),required=parseFloat(rule[k]);
            if(rule[k].indexOf('*')>=0&&inv>0)return {metric:k,required:required,actual:v.actual,state:'waived',met:true};
            return {metric:k,required:required,actual:v.actual,state:v.state,met:Number.isFinite(v.actual)?v.actual>=required:null};
        });
    }
    function score(kind,d){
        if(!state.rideStatRequirements||!d||!kind)return 0;
        var rows=assess(kind.type,d,null);
        var s=rows.reduce(function(n,r){
            if(['highest_drop_height','number_of_drops','inversion','ride_length','max_speed'].indexOf(r.metric)<0||r.met===null||r.state==='waived')return n;
            var weight=r.metric==='highest_drop_height'||r.metric==='number_of_drops'||r.metric==='inversion'?56:r.metric==='ride_length'?48:24;
            return n+(r.met?10:-weight*Math.max(.25,1-r.actual/r.required));
        },0);
        // Estimated deficits are strong ranking signals, not hard bans; measured
        // good reference layouts and scenario restrictions still have their own policy.
        return Math.max(-180,Math.min(50,s));
    }
    function observe(type,d,r){if(state.rideStatRequirements)last=assess(type,d,r);}
    function report(){return !state.rideStatRequirements?['OFF']:['ON | '+Object.keys(rules).length+' ride types','Native rating penalties; not safety limits.','Latest verified ride assessment:'].concat(last.length?last.map(function(x){return x.metric+': '+(x.actual===null?'unknown':x.actual.toFixed(2))+' / '+x.required+' | '+x.state+' | '+(x.met===null?'unknown':x.met?'met':'below minimum');}):['No verified requirement assessment yet.']);}
    return Object.freeze({assess:assess,score:score,observe:observe,report:report,targets:targets,approxLength:approxLength});
}
