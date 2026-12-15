// Muodostettavien valtioiden nimet, liput ja ydinalueet.
window.FORMABLE_NATIONS = Object.freeze({
  sovietUnion: Object.freeze({
    name: 'Soviet Union',
    color: '#8b0000',
    flagTag: 'ru_sov',
    coreNations: Object.freeze(['ua', 'md', 'by', 'ee', 'lv', 'lt', 'am', 'ge', 'az', 'kz', 'kg', 'uz', 'tm', 'tj'])
  }),
  germanReich: Object.freeze({
    name: 'German Reich',
    color: '#252525',
    flagTag: 'de_nzi',
    coreNations: Object.freeze(['at', 'pl', 'cz'])
  }),
  czechoslovakia: Object.freeze({
    name: 'Czechoslovakia',
    color: '#005bbb',
    flagTag: 'cz',
    coreNations: Object.freeze(['cz', 'sk'])
  }),
  yugoslavia: Object.freeze({
    name: 'Yugoslavia',
    color: '#883499',
    flagTag: 'yug',
    coreNations: Object.freeze(['si', 'hr', 'ba', 'rs', 'me', 'mk', 'xk'])
  }),
  nordic: Object.freeze({
    name: 'Nordic Union',
    color: '#0055a4',
    flagTag: 'nord',
    coreNations: Object.freeze(['se', 'no', 'dk', 'fi', 'is'])
  }),
  greaterIsrael: Object.freeze({
    name: 'Greater Israel',
    color: '#4dc8ee',
    flagTag: 'il',
    coreNations: Object.freeze(['il', 'ps', 'jo', 'eg', 'lb', 'sy'])
  }),
  dutchEmpire: Object.freeze({
    name: 'Dutch Empire',
    color: '#21468b',
    flagTag: 'nl',
    coreNations: Object.freeze(['nl', 'be', 'lu'])
  }),
  frenchEmpire: Object.freeze({
    name: 'French Empire',
    color: '#0055a4',
    flagTag: 'fr',
    coreNations: Object.freeze(['fr', 'be', 'lu'])
  }),
  iberianUnion: Object.freeze({
    name: 'Iberian Union',
    color: '#e6e21c',
    flagTag: 'es',
    coreNations: Object.freeze(['es', 'pt'])
  }),
  ottomanEmpire: Object.freeze({
    name: 'Ottoman Empire',
    color: '#800000',
    flagTag: 'tr',
    coreNations: Object.freeze(['tr', 'gr', 'bg', 'ro', 'rs', 'me', 'al'])
  }),
  austrianEmpire: Object.freeze({
    name: 'Austrian Empire',
    color: '#e8fae8',
    flagTag: 'at',
    coreNations: Object.freeze(['at', 'cz', 'sk', 'si', 'hr'])
  }),
  arabUnion: Object.freeze({
    name: 'Arab Union',
    color: '#ffcc00',
    flagTag: 'ar',
    coreNations: Object.freeze(['sa', 'eg', 'iq', 'sy', 'jo', 'lb', 'kw', 'ae', 'om', 'qa', 'bh'])
  }),
  turkestan: Object.freeze({
    name: 'Turkestan',
    color: '#ff6600',
    flagTag: 'tk',
    coreNations: Object.freeze(['kz', 'kg', 'uz', 'tm', 'tj'])
  }),
  persianEmpire: Object.freeze({
    name: 'Persian Empire',
    color: '#f4a460',
    flagTag: 'ir',
    coreNations: Object.freeze(['ir', 'af', 'tm', 'uz', 'kz'])
  }),
  byzantineEmpire: Object.freeze({
    name: 'Byzantine Empire',
    color: '#ff4500',
    flagTag: 'byz',
    coreNations: Object.freeze(['gr', 'tr', 'bg', 'al'])
  }),
  romanEmpire: Object.freeze({
    name: 'Roman Empire',
    color: '#ffd700',
    flagTag: 'rom',
    coreNations: Object.freeze(['it', 'gr', 'es', 'fr'])
  })
});
