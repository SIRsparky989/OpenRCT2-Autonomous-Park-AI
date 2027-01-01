/* Learning decisions: distinguish a rejected layout from a soft preference.
 * Session-only, bounded, no storage writes and no native actions. */
function createLearningDecisionAuditMotor(engines,registerInitializer){
    "use strict";
    var state,gen=-1,cycle=-1,rows={},seen={},n=0;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function current(){
        if(gen!==state.generation||cycle!==state.cycles){gen=state.generation;cycle=state.cycles;rows={};seen={};n=0;}
    }
    function note(type,d,action,reason){
        if(state.dry||!d||!d.steps)return;
        current();if(n>=1600)return;
        var id=type+':'+(d.signature||d.steps.length)+':'+action+':'+reason;
        if(seen[id])return;seen[id]=true;n++;
        var row=rows[type]||(rows[type]={}),key=action+' | '+reason;
        row[key]=(row[key]||0)+1;
    }
    function lines(type){
        current();var row=rows[type]||{};
        return Object.keys(row).sort().map(function(k){return 'Learning round '+cycle+' '+k+': '+row[k];});
    }
    return Object.freeze({note:note,lines:lines});
}
