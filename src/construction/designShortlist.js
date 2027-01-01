/*
 * Autonomous Park AI v0.22.0 – construction/designShortlist
 * Owns design shortlist responsibilities.
 * Explicit dependencies: buildPriority, coasterStrategy, constructionCosts, coordinates, parkState, terrainDesign, trackGeometry
 * Private variables and functions remain in this motor closure.
 */
function createDesignShortlistMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var footprintAreas;

    function footprintArea(kind, design){
        if (!kind.flat)return 1;
        var cacheKey = design && design.signature;
        if (cacheKey && footprintAreas[cacheKey] !== undefined)return footprintAreas[cacheKey];
        var foot = design && design.foot || engines.coordinates.shape(kind.piece), minX = Infinity, minY = Infinity, maxX = - Infinity, maxY = - Infinity;
        if (!foot.length)return Infinity;
        foot.forEach(function(p){
            minX = Math.min(minX, p.x);
            minY = Math.min(minY, p.y);
            maxX = Math.max(maxX, p.x);
            maxY = Math.max(maxY, p.y);
        });
        var area = (maxX - minX + 1) * (maxY - minY + 1);
        if (cacheKey){
            footprintAreas[cacheKey] = area;
            var keys = Object.keys(footprintAreas);
            if (keys.length > 768)keys.slice(0, 128).forEach(function(k){
                delete footprintAreas[k];
            });
        }
        return area;
    }

    function compactChoices(items){
        var ranks = items.map(function(it){
            return {it:it, area:footprintArea(it.kind, it.design)};
        }).sort(function(a, b){
            return a.area - b.area || engines.buildPriority.compareBuild(a.it, b.it);
        });
        var smallFlat = ranks.filter(function(x){
            return x.it.kind.flat && !x.it.kind.tracked;
        }), smallTrack = ranks.filter(function(x){
            return x.it.kind.tracked;
        }), shops = ranks.filter(function(x){
            return !x.it.kind.flat;
        }), out = [];
        // One of each feasible class instead of repeatedly testing large coasters.
        [smallFlat[0], smallTrack[0], shops[0], smallFlat.filter(function(x){
            return x.it.kind.type !== smallFlat[0].it.kind.type;
        })[0]].forEach(function(x){
            if (x && out.indexOf(x.it) < 0)out.push(x.it);
        });
        return out;
    }

    function compactProbeChoices(items, cycle){
        var hasRide = items.some(function(it){
            return it.kind.flat;
        }), ranked = items.filter(function(it){
            return it.kind.flat || !hasRide || it.priority >= 5;
        });
        // If a genuinely small tracked layout is ready, alternate first priority
        // with compact flats. Non-urgent shops remain in the regular search.
        if (cycle % 2 === 0){
            var i = ranked.findIndex(function(it){
                return it.kind.tracked && footprintArea(it.kind, it.design) <= 24;
            });
            if (i > 0)ranked.unshift(ranked.splice(i, 1)[0]);
        }
        return ranked;
    }

    function readyGrowthChoices(items, pass){
        var urgent = items.filter(function(it){
            return it.priority >= 5;
        }).sort(engines.buildPriority.compareBuild), coasters = items.filter(function(it){
            return it.kind.cat === 'rollercoaster' && it.design;
        });
        function size(a, b){
            return footprintArea(a.kind, a.design) - footprintArea(b.kind, b.design) || a.design.steps.length - b.design.steps.length || engines.buildPriority.compareBuild(a, b);
        }
        var out = [], groups = {}, types = [];
        coasters.sort(size).forEach(function(it){
            if (!groups[it.kind.type]){
                groups[it.kind.type] = [];
                types.push(it.kind.type);
            }
            groups[it.kind.type].push(it);
        });
        if (types.length > 1){
            var offset = Math.floor(Math.max(0, pass - 2) / 2) % types.length;
            types = types.slice(offset).concat(types.slice(0, offset));
        }
        function add(it){
            if (it && out.indexOf(it) < 0)out.push(it);
        }
        add(urgent[0]);
        // Ready / recovery fast path must not systematically discard the new
        // learned-scale designs because they cover more ground.
        if(state.profile===2&&(park.getFlag('noMoney')||park.cash>=100000)){
            var ambitious=coasters.filter(function(it){return it.design.engineeringCreative;}).sort(engines.buildPriority.compareBuild);
            if(ambitious.length)add(ambitious[0]);
        }
        types.slice(0, 3).forEach(function(t){
            add(groups[t][0]);
        });
        // Mixed must have a chance to evaluate both sources before giving up.
        var first = out.filter(function(it){
            return it.kind.cat === 'rollercoaster';
        })[0];
        if (first){
            var alternate = coasters.filter(function(it){
                return it !== first && !!it.design.library !== !!first.design.library;
            })[0];
            add(alternate || groups[first.kind.type][1]);
        }
        var low = compactChoices(items.filter(function(it){
            return it.kind.cat !== 'rollercoaster';
        }));
        low.slice(0, 2).forEach(add);
        return out;
    }

    function readyCoasterChoices(items,pass,preferImport){
        var by={},types=[],out=[];
        items.forEach(function(it){
            if(it.kind.cat!=='rollercoaster'||!it.design||state.trackSource===1&&!it.design.library||state.trackSource===3&&it.design.library)return;
            var t=it.kind.type;if(!by[t]){by[t]=[];types.push(t);}by[t].push(it);
        });
        if(!types.length)return out;
        types.sort(function(a,b){return engines.buildPriority.compareBuild(by[a].slice().sort(engines.buildPriority.compareBuild)[0],by[b].slice().sort(engines.buildPriority.compareBuild)[0]);});
        var off=Math.max(0,pass-1)%types.length;
        types=types.slice(off).concat(types.slice(0,off)).slice(0,3);
        var alternatives=[];
        function add(it,to){if(it&&out.indexOf(it)<0&&alternatives.indexOf(it)<0)to.push(it);}
        types.forEach(function(t){
            var g=by[t].slice().sort(engines.buildPriority.compareBuild),own=g.filter(function(it){return !it.design.library;}),
                imported=g.filter(function(it){return it.design.library;});
            imported.sort(function(a,b){return Number(engines.coasterStrategy.referenceEligible(b.kind,b.design))-Number(engines.coasterStrategy.referenceEligible(a.kind,a.design))||
                Number(!!a.design.adapted)-Number(!!b.design.adapted)||engines.buildPriority.compareBuild(a,b);});
            var experiments=own.filter(function(it){return it.design.composedCourse||it.design.terrainCreative||it.design.free;});
            var explore=experiments.length?experiments[Math.max(0,pass-1)%experiments.length]:own[0];
            if(pass%3!==0&&explore){add(explore,out);add(own[0],alternatives);add(imported[0],out);}
            else if(preferImport){add(imported[0],out);add(own[0],out);}
            else{add(own[0],out);add(imported[0],out);}
            function size(a,b){return footprintArea(a.kind,a.design)-footprintArea(b.kind,b.design)||engines.buildPriority.compareBuild(a,b);}
            add(imported.slice().sort(size)[0],alternatives);add(own.slice().sort(size)[0],alternatives);
        });
        return out.concat(alternatives);
    }

    function ambitiousProbeChoices(items, cycle){
        var by = {}, types = [];
        items.forEach(function(it){
            var d = it.design;
            if (it.kind.cat !== 'rollercoaster' || !d || d.compactCreative && !d.composedCourse || !d.openTrack && d.steps.length < engines.terrainDesign.terrainMinimum(it.kind) || state.trackSource === 1 && !d.library || state.trackSource === 3 && d.library)return;
            var t = it.kind.type;
            if (!by[t]){
                by[t] = [];
                types.push(t);
            }
            by[t].push(it);
        });
        types.sort(function(a, b){
            return engines.buildPriority.compareBuild(by[a].slice().sort(engines.buildPriority.compareBuild)[0], by[b].slice().sort(engines.buildPriority.compareBuild)[0]);
        });
        if (types.length > 1){
            var off = Math.max(0, cycle - 1) % types.length;
            types = types.slice(off).concat(types.slice(0, off));
        }
        var out = [];
        types.slice(0, 3).forEach(function(t){
            var g = by[t].slice().sort(engines.buildPriority.compareBuild), own = g.filter(function(it){
                return !it.design.library;
            }), imports = g.filter(function(it){
                return it.design.library;
            });
            if (own.length)out.push(own[0]);
            if (imports.length)out.push(imports[0]);
        });
        return out;
    }

    function creativeProbeChoices(items, cycle){
        var groups = {}, types = [];
        items.forEach(function(it){
            if (it.kind.cat !== 'rollercoaster' || !it.design || it.design.openTrack)return;
            var t = it.kind.type;
            if (!groups[t]){
                groups[t] = [];
                types.push(t);
            }
            groups[t].push(it);
        });
        var own = types.filter(function(t){
            return groups[t].some(function(it){
                return !it.design.library;
            });
        });
        if(!types.length)return [];
        if(!own.length)return readyCoasterChoices(items,cycle,true);
        // One prebuilt and one self-built per type, plus a second independent
        // small geometry. Rotate the first type and second shape between rounds.
        function size(a, b){
            return footprintArea(a.kind, a.design) - footprintArea(b.kind, b.design) || engines.constructionCosts.estimate(a.kind, a.design) - engines.constructionCosts.estimate(b.kind, b.design) || engines.buildPriority.compareBuild(a, b);
        }
        own.sort(function(a, b){
            return size(groups[a].filter(function(it){
                return !it.design.library;
            }).sort(size)[0], groups[b].filter(function(it){
                return !it.design.library;
            }).sort(size)[0]);
        });
        var all=own.concat(types.filter(function(t){return own.indexOf(t)<0;})),off = Math.max(0, cycle - 1) % all.length, order = all.slice(off).concat(all.slice(0, off)).slice(0, 3), out = [], alternatives = [];
        order.forEach(function(t){
            var g = groups[t], custom = g.filter(function(it){
                return !it.design.library;
            }).sort(size), ready = g.filter(function(it){
                return !!it.design.library;
            }).sort(size);
            var strongest=custom.slice().sort(engines.buildPriority.compareBuild)[0];
            if(strongest)out.push(strongest);
            if(custom[0]&&custom[0]!==strongest)alternatives.push(custom[0]);
            if (ready.length && state.trackSource !== 3)out.push(ready[0]);
            if (custom.length > 1)alternatives.push(custom[1 + (Math.max(0, cycle - 1) % (custom.length - 1))]);
            var quality = custom.slice().sort(engines.buildPriority.compareBuild).filter(function(it){
                return it !== custom[0] && alternatives.indexOf(it) < 0;
            });
            if (quality.length)alternatives.push(quality[0]);
        });
        return out.concat(alternatives);
    }

    function designShortlist(kind, options, p, noSiteRounds){
        var ranked=rankedShortlist(kind,options,p,noSiteRounds);
        if(kind.cat==='rollercoaster'&&state.trackSource!==1){
            var trials=options.filter(function(o){return !o.design.library;});
            if(trials.length){
                var trial=trials[(Math.max(1,state.cycles)-1)%trials.length];
                ranked=ranked.filter(function(o){return o!==trial;});
                trial.experiment=true;ranked.unshift(trial);
            }
        }
        return ranked;
    }
    function rankedShortlist(kind, options, p, noSiteRounds){
        if (!options.length)return [];
        function libraryRotation(pool, n){
            if (pool.length <= n)return pool.slice();
            var first = pool[0], rest = pool.slice(1), off = ((Math.max(1, state.cycles) - 1) * Math.max(1, n - 1)) % rest.length, out = [first].concat(rest.slice(off).concat(rest.slice(0, off)).slice(0, n - 1));
            if (noSiteRounds >= 1){
                var small = pool.slice().sort(function(a, b){
                    return footprintArea(kind, a.design) - footprintArea(kind, b.design) || b.score - a.score;
                })[0];
                if (out.indexOf(small) < 0)out[out.length - 1] = small;
            }
            return out;
        }
        if (kind.type === 90 && state.trackSource !== 1)return options.slice(0, 4);
        if (kind.importOnly || kind.tracked && state.trackSource === 1)return libraryRotation(options, 4);
        if(options.every(function(o){return o.design.library;}))return libraryRotation(options,4);
        var imported = options.filter(function(o){
            return o.design.library;
        });
        if (imported.length && state.trackSource !== 3){
            var rest = options.filter(function(o){
                return !o.design.library;
            });
            var shortlist = rest.length ? designShortlist(kind, rest, p, noSiteRounds):[];
            var alternatives=libraryRotation(imported,2), adapted=imported.filter(function(o){return o.design.adapted;})[0], original=imported.filter(function(o){return !o.design.adapted;})[0];
            if(adapted&&original) alternatives=[original,adapted];
            return shortlist.slice(0,5).concat(alternatives);
        }
        if (!kind.advanced || p !== 2){
            var ordinary = options.slice(0, 2), compact = options.slice().sort(function(a, b){
                return a.design.foot.length - b.design.foot.length || b.score - a.score;
            })[0];
            if (ordinary.indexOf(compact) < 0)ordinary.push(compact);
            var shuttle = options.filter(function(o){
                return o.design.openTrack;
            })[0];
            if (shuttle && ordinary.indexOf(shuttle) < 0)ordinary.push(shuttle);
            if(kind.cat==='rollercoaster'){
                var normal=options.filter(function(o){return !o.design.openTrack&&[2,3,4,23,35,36].indexOf(o.design.operatingMode)<0;})[0];
                if(normal&&ordinary.indexOf(normal)<0)ordinary.push(normal);
            }
            return ordinary;
        }
        var compact = options.filter(function(o){
            return o.design.compactCreative && o.design.physics && o.design.physics.ok;
        }).sort(function(a, b){
            return footprintArea(kind, a.design) - footprintArea(kind, b.design) || engines.constructionCosts.estimate(kind, a.design) - engines.constructionCosts.estimate(kind, b.design) || b.score - a.score;
        });
        // The small native Classic Mini shapes must be visible on the first pass,
        // not only after several months of failed larger geometry searches.
        if (kind.dynamicNative){
            var circuit = options.filter(function(o){
                return !o.design.openTrack && !o.design.compactCreative;
            }), launches = options.filter(function(o){
                return o.design.openTrack;
            }), quality = compact.slice().sort(function(a, b){
                return b.score - a.score;
            }), small = circuit.slice().sort(function(a, b){
                return footprintArea(kind, a.design) - footprintArea(kind, b.design) || b.score - a.score;
            });
            var concave = compact.filter(function(o){
                return o.design.concave;
            })[0];
            var composed=options.filter(function(o){return o.design.composedCourse;});
            return [composed[0], composed.slice().sort(function(a,b){return footprintArea(kind,a.design)-footprintArea(kind,b.design)||b.score-a.score;})[0], circuit[0], quality[0], launches[0], compact[0], concave, circuit[1] || quality[1] || launches[1], options[(Math.max(1, state.cycles) - 1) % options.length]].filter(function(o, i, a){
                return o && a.indexOf(o) === i;
            });
        }
        var launches = options.filter(function(o){
            return o.design.openTrack;
        }), launch = launches[0];
        var creative = options.filter(function(o){
            var m = o.metrics, pr = engines.trackGeometry.trackProfile(kind.type);
            return !o.design.openTrack && m && !m.oval && m.complexity >= (kind.cat === 'rollercoaster' && kind.type !== 4 ? (kind.type === 2 ? 32:45):25) && (!(kind.cat === 'rollercoaster' && kind.type !== 4) || m.left && m.right && (!pr.inversions || pr.vertical || o.design.inversions >= 1) && (!pr.bank || m.banked >= 2) && (!pr.mouse || o.design.steps.filter(function(t){
                return t.type === 50 || t.type === 51;
            }).length >= 2));
        });
        var free = creative.filter(function(o){
            return o.design.free;
        });
        var pool = free.length ? free:creative;
        var engineered=options.filter(function(o){return o.design.engineeringCreative;});
        if(engineered.length)pool=engineered.concat(pool.filter(function(o){return engineered.indexOf(o)<0;}));
        if (!pool.length){
            if (compact.length){
                // Preserve a mixture of the smallest and stronger shapes. If the
                // smallest shape cannot fit a station/exit, a slightly longer shape
                // may fit the very same waterfront.
                var ranked = compact.slice().sort(function(a, b){
                    return b.score - a.score;
                }), rotated = compact[(Math.max(1, state.cycles) - 1) % compact.length];
                return [compact[0], ranked[0], ranked[1], rotated, compact[1]].filter(function(o, i, a){
                    return o && a.indexOf(o) === i;
                });
            }else if (kind.cat === 'rollercoaster' && kind.type !== 4){
                var viable=options.filter(function(o){return !o.design.openTrack;}).slice(0,2);
                return viable.concat(launches.length?[launch].concat(launches.filter(function(o){
                    return o.design.operatingMode!==launch.design.operatingMode;
                }).slice(0,1)):[]);
            }else pool = options;
        }
        var selected = pool.slice(0, 2);
        if (pool.length > 2){
            var diverse = pool.slice(2).sort(function(a, b){
                return b.novelty - a.novelty || b.score - a.score;
            })[0];
            selected.push(diverse);
        }
        if (kind.type === 19 && !selected.some(function(o){
            return (o.design.steps || []).some(function(t){
                return [58, 59, 60, 61].indexOf(t.type) >= 0;
            });
        })){
            var cork = options.filter(function(o){
                return (o.design.steps || []).some(function(t){
                    return [58, 59, 60, 61].indexOf(t.type) >= 0;
                });
            })[0];
            if (cork && pool.indexOf(cork) >= 0 && selected.indexOf(cork) < 0)selected.push(cork);
        }
        if (noSiteRounds >= 1){
            var small = pool.filter(function(o){
                return selected.indexOf(o) < 0;
            }).sort(function(a, b){
                return footprintArea(kind, a.design) - footprintArea(kind, b.design) || b.score - a.score;
            })[0];
            if (small)selected.push(small);
        }
        // Reserve compact candidates before truncation by Mixed's library shortlist.
        if (compact.length){
            var reserve = compact.filter(function(o){
                return selected.indexOf(o) < 0;
            });
            if (!selected.some(function(o){
                return o.design.compactCreative;
            }))selected.splice(Math.min(2, selected.length), 0, reserve.shift());
            if (noSiteRounds >= 1 && reserve.length)selected.splice(Math.min(3, selected.length), 0, reserve[0]);
        }
        if (launch && selected.indexOf(launch) < 0)selected.push(launch);
        var other = launches.filter(function(o){
            return launch && o.design.operatingMode !== launch.design.operatingMode;
        })[0];
        if (other && selected.indexOf(other) < 0)selected.push(other);
        return selected;
    }

    registerInitializer(481, function () {
        footprintAreas = {};
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        ambitiousProbeChoices: ambitiousProbeChoices,
        compactChoices: compactChoices,
        compactProbeChoices: compactProbeChoices,
        creativeProbeChoices: creativeProbeChoices,
        designShortlist: designShortlist,
        footprintArea: footprintArea,
        readyGrowthChoices: readyGrowthChoices,
        readyCoasterChoices:readyCoasterChoices
    });
}
