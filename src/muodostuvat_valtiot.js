// Muodostettavien valtioiden nimet, liput, ydinalueet ja päätökset.
// Jokaisella valtiolla voi olla `decision`, joka kertoo kuka sen voi muodostaa ja miten päätös näytetään:
//   nations: 'core' = mikä tahansa ydinvaltio voi muodostaa sen, tai taulukko tietyistä valtiotunnuksista.
//   eyebrow/title/button/formedButton/formedStatus: päätöspaneelin tekstit.
// Päätöksen saa käyttöön lisäämällä `decision` — erillistä HTML-paneelia ei tarvita.
// Muodostaminen vaatii, että pelaaja hallitsee kaikki `coreNations`-valtioiden ydinalueet.
window.FORMABLE_NATIONS = Object.freeze({
  sovietUnion: Object.freeze({
    name: 'Soviet Union',
    color: '#8b0000',
    flagTag: 'ru_sov',
    coreNations: Object.freeze(['ua', 'md', 'by', 'ee', 'lv', 'lt', 'am', 'ge', 'az', 'kz', 'kg', 'uz', 'tm', 'tj']),
    decision: Object.freeze({
      nations: Object.freeze(['ru']),
      eyebrow: 'Russian national decision',
      title: 'Reform the Soviet Union',
      button: 'Reform the Soviet Union',
      formedButton: 'Soviet Union Reformed',
      formedStatus: 'Russia has been reformed as the Soviet Union.'
    })
  }),
  germanReich: Object.freeze({
    name: 'German Reich',
    color: '#252525',
    flagTag: 'de_nzi',
    coreNations: Object.freeze(['at', 'pl', 'cz']),
    decision: Object.freeze({
      nations: Object.freeze(['de']),
      eyebrow: 'German national decision',
      title: 'Bring back the glory of the German nation',
      button: 'Reform the German Reich',
      formedButton: 'German Reich Reformed',
      formedStatus: 'Germany has been reformed as the German Reich.'
    })
  }),
  czechoslovakia: Object.freeze({
    name: 'Czechoslovakia',
    color: '#005bbb',
    flagTag: 'cz',
    coreNations: Object.freeze(['cz', 'sk']),
    decision: Object.freeze({
      nations: Object.freeze(['cz']),
      eyebrow: 'Czech national decision',
      title: 'Reformation of Czechoslovakia',
      button: 'Reform Czechoslovakia',
      formedButton: 'Czechoslovakia Reformed',
      formedStatus: 'Czechoslovakia has been reformed.'
    })
  }),
  yugoslavia: Object.freeze({
    name: 'Yugoslavia',
    color: '#883499',
    flagTag: 'yug',
    coreNations: Object.freeze(['si', 'hr', 'ba', 'rs', 'me', 'mk', 'xk']),
    decision: Object.freeze({
      nations: 'core',
      eyebrow: 'Former Yugoslavia shared decision',
      title: 'Reformation of Yugoslavia',
      button: 'Reform Yugoslavia',
      formedButton: 'Yugoslavia Reformed',
      formedStatus: 'Yugoslavia has been reformed.'
    })
  }),
  nordic: Object.freeze({
    name: 'Nordic Union',
    color: '#0055a4',
    flagTag: 'nord',
    coreNations: Object.freeze(['se', 'no', 'dk', 'fi', 'is']),
    decision: Object.freeze({
      nations: 'core',
      eyebrow: 'Nordic Shared Decision',
      title: 'Formation of the Nordic Union',
      button: 'Form Nordic Union',
      formedButton: 'Nordic Union Formed',
      formedStatus: 'Nordic Union has been formed.'
    })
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
