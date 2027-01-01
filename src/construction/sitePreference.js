/* Compact growth is a soft preference, not a construction boundary. */
function createSitePreferenceMotor(engines,registerInitializer){
    "use strict";
    function distance(p,centres){
        return centres.length?centres.reduce(function(n,c){return Math.min(n,engines.coordinates.dist(c,p));},999):0;
    }
    function score(d,misses){return Math.round((12/(1+d/12))*Math.max(.15,1-(misses||0)*.25));}
    function prioritize(anchors,centres,sample,misses){
        if(!centres.length||!anchors.length||misses>=3||sample<2)return anchors;
        var sorted=anchors.map(function(a,i){return {a:a,rank:i,d:distance(a,centres)};});
        sorted.sort(function(a,b){return a.d-b.d||a.rank-b.rank;});
        var local=sorted.slice(0,Math.max(1,Math.floor(sample*.5))).map(function(a){return a.a;});
        return local.concat(anchors.filter(function(a){return local.indexOf(a)<0;}));
    }
    return Object.freeze({distance:distance,score:score,prioritize:prioritize});
}
