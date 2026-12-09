const money = {'0': 0}

CITIES.forEach(({ city, capital }) => {
  money[city] = capital ? 500 : 100
})
