document.addEventListener('DOMContentLoaded', function() {
    let cities = [];
    let currentCityId = null;
    let isLoading = false;

    const elements = {
        loadingState: null,
        errorState: null,
        appInterface: null,
        errorMessage: null,
        retryBtn: null,
        refreshBtn: null,
        addCityBtn: null,
        citiesList: null,
        currentCityTitle: null,
        forecastCards: null,
        addCityModal: null,
        modalOverlay: null,
        closeModalBtn: null,
        cancelBtn: null,
        saveCityBtn: null,
        cityInput: null,
        autocompleteList: null,
        cityError: null,
        geoPromptState: null,
        allowGeoBtn: null,
        denyGeoBtn: null
    };

    function cacheElements() {
        elements.loadingState = document.getElementById('loading-state');
        elements.errorState = document.getElementById('error-state');
        elements.appInterface = document.getElementById('app-interface');
        elements.errorMessage = document.getElementById('error-message');
        elements.retryBtn = document.getElementById('retry-btn');
        elements.refreshBtn = document.getElementById('refresh-btn');
        elements.addCityBtn = document.getElementById('add-city-btn');
        elements.citiesList = document.getElementById('cities-list');
        elements.currentCityTitle = document.getElementById('current-city-title');
        elements.forecastCards = document.getElementById('forecast-cards');
        elements.addCityModal = document.getElementById('add-city-modal');
        elements.modalOverlay = document.getElementById('modal-overlay');
        elements.closeModalBtn = document.getElementById('close-modal-btn');
        elements.cancelBtn = document.getElementById('cancel-btn');
        elements.saveCityBtn = document.getElementById('save-city-btn');
        elements.cityInput = document.getElementById('city-input');
        elements.autocompleteList = document.getElementById('autocomplete-list');
        elements.cityError = document.getElementById('city-error');
        elements.geoPromptState = document.getElementById('geo-prompt-state');
        elements.allowGeoBtn = document.getElementById('allow-geo-btn');
        elements.denyGeoBtn = document.getElementById('deny-geo-btn');
    }

    function setupEventListeners() {
        elements.refreshBtn.addEventListener('click', refreshWeather);
        elements.retryBtn.addEventListener('click', retryLoading);
        elements.addCityBtn.addEventListener('click', showAddCityModal);
        elements.closeModalBtn.addEventListener('click', hideAddCityModal);
        elements.cancelBtn.addEventListener('click', hideAddCityModal);
        elements.modalOverlay.addEventListener('click', hideAddCityModal);
        elements.saveCityBtn.addEventListener('click', handleSaveCity);
        elements.allowGeoBtn.addEventListener('click', requestGeolocation);
        elements.denyGeoBtn.addEventListener('click', handleDenyGeolocation);
        
        elements.cityInput.addEventListener('input', function(e) {
            handleCityInput(e.target.value);
        });
        
        elements.cityInput.addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                handleSaveCity();
            }
        });
        
        document.addEventListener('click', function(e) {
            if (!e.target.closest('.autocomplete-container')) {
                elements.autocompleteList.innerHTML = '';
            }
        });
    }

    async function initApp() {
        showLoading();
        loadFromStorage();
        
        const hasCities = cities.length > 0;
        const geoDenied = wasGeolocationDenied();
        
        if (hasCities) {
            await loadWeatherForAllCities();
            
            if (currentCityId && cities.find(c => c.id === currentCityId)) {
                await selectCity(currentCityId);
            } else if (cities.length > 0) {
                await selectCity(cities[0].id);
            }
            
            showAppInterface();
        } else if (!geoDenied) {
            showGeolocationPrompt();
        } else {
            showAppInterface();
            showAddCityModal();
        }
    }

    function showGeolocationPrompt() {
        elements.loadingState.classList.add('hidden');
        elements.errorState.classList.add('hidden');
        elements.appInterface.classList.add('hidden');
        elements.geoPromptState.classList.remove('hidden');
    }

    function hideGeolocationPrompt() {
        elements.geoPromptState.classList.add('hidden');
    }

    function handleDenyGeolocation() {
        saveGeolocationDenied();
        hideGeolocationPrompt();
        showAppInterface();
        showAddCityModal();
    }

    async function requestGeolocation() {
        if (!navigator.geolocation) {
            showError('Геолокация не поддерживается браузером');
            return;
        }
        
        elements.allowGeoBtn.disabled = true;
        elements.allowGeoBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Определение...';
        
        navigator.geolocation.getCurrentPosition(
            async (position) => {
                try {
                    const lat = position.coords.latitude;
                    const lon = position.coords.longitude;
                    
                    const weatherData = await getWeatherByCoords(lat, lon);
                    const cityName = await getCityNameByCoords(lat, lon);
                    
                    const city = {
                        id: 'current_location_' + Date.now(),
                        name: cityName || 'Текущее местоположение',
                        isCurrentLocation: true,
                        coords: { lat, lon },
                        currentTemp: weatherData.current.temperature_2m,
                        currentWeather: getWeatherDescription(weatherData.current.weather_code),
                        lastUpdated: Date.now()
                    };
                    
                    cities = [city];
                    currentCityId = city.id;
                    
                    saveToStorage();
                    hideGeolocationPrompt();
                    await selectCity(city.id);
                    showAppInterface();
                    
                } catch (error) {
                    showError(error.message);
                }
            },
            (error) => {
                elements.allowGeoBtn.disabled = false;
                elements.allowGeoBtn.innerHTML = '<i class="fas fa-check"></i> Разрешить';
                
                switch(error.code) {
                    case error.PERMISSION_DENIED:
                        saveGeolocationDenied();
                        hideGeolocationPrompt();
                        showAppInterface();
                        showAddCityModal();
                        break;
                    case error.POSITION_UNAVAILABLE:
                        showError('Информация о местоположении недоступна');
                        break;
                    case error.TIMEOUT:
                        showError('Время ожидания истекло');
                        break;
                    default:
                        showError('Неизвестная ошибка геолокации');
                }
            },
            {
                timeout: 10000,
                enableHighAccuracy: true
            }
        );
    }

    async function getWeatherByCoords(lat, lon) {
        try {
            const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m,pressure_msl&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_sum,wind_speed_10m_max&timezone=auto&forecast_days=3`;
            
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error('Ошибка при получении данных о погоде');
            }
            
            return await response.json();
        } catch (error) {
            throw error;
        }
    }

    async function getCityNameByCoords(lat, lon) {
        try {
            const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&accept-language=ru`;
            
            const response = await fetch(url);
            
            if (!response.ok) {
                return null;
            }
            
            const data = await response.json();
            return data.address.city || data.address.town || data.address.village || null;
        } catch (error) {
            return null;
        }
    }

    async function searchCity(cityName) {
        try {
            const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(cityName)}&limit=5&accept-language=ru`;
            
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error('Ошибка при поиске города');
            }
            
            const data = await response.json();
            
            if (!data || data.length === 0) {
                throw new Error('Город не найден');
            }
            
            return {
                name: data[0].display_name.split(',')[0],
                lat: parseFloat(data[0].lat),
                lon: parseFloat(data[0].lon)
            };
        } catch (error) {
            throw error;
        }
    }

    async function searchCitiesAutocomplete(query) {
        if (query.length < 2) {
            return [];
        }
        
        try {
            const citiesList = [
                "Москва", "Санкт-Петербург", "Новосибирск", "Екатеринбург", "Казань",
                "Нижний Новгород", "Челябинск", "Самара", "Омск", "Ростов-на-Дону",
                "Уфа", "Красноярск", "Пермь", "Воронеж", "Волгоград",
                "Краснодар", "Саратов", "Тюмень", "Тольятти", "Ижевск",
                "Барнаул", "Ульяновск", "Иркутск", "Хабаровск", "Ярославль",
                "Владивосток", "Махачкала", "Томск", "Оренбург", "Кемерово",
                "Киев", "Минск", "Астана", "Ташкент", "Ереван",
                "Лондон", "Париж", "Берлин", "Мадрид", "Рим",
                "Нью-Йорк", "Токио", "Пекин", "Сидней", "Дубай"
            ];
            
            return citiesList.filter(city => 
                city.toLowerCase().includes(query.toLowerCase())
            ).slice(0, 5);
            
        } catch (error) {
            return [];
        }
    }

    function getWeatherDescription(weatherCode) {
        const weatherMap = {
            0: "Ясно", 1: "Преимущественно ясно", 2: "Переменная облачность", 3: "Пасмурно",
            45: "Туман", 48: "Туман с изморозью", 51: "Легкая морось", 53: "Умеренная морось",
            55: "Сильная морось", 56: "Легкая ледяная морось", 57: "Сильная ледяная морось",
            61: "Небольшой дождь", 63: "Умеренный дождь", 65: "Сильный дождь",
            66: "Легкий ледяной дождь", 67: "Сильный ледяной дождь", 71: "Небольшой снег",
            73: "Умеренный снег", 75: "Сильный снег", 77: "Снежная крупа", 80: "Небольшие ливни",
            81: "Умеренные ливни", 82: "Сильные ливни", 85: "Небольшой снегопад",
            86: "Сильный снегопад", 95: "Гроза", 96: "Гроза с небольшим градом",
            99: "Гроза с сильным градом"
        };
        
        return weatherMap[weatherCode] || "Неизвестно";
    }

    function getWeatherIcon(weatherCode) {
        const iconMap = {
            0: "fas fa-sun", 1: "fas fa-sun", 2: "fas fa-cloud-sun", 3: "fas fa-cloud",
            45: "fas fa-smog", 48: "fas fa-smog", 51: "fas fa-cloud-rain", 53: "fas fa-cloud-rain",
            55: "fas fa-cloud-rain", 56: "fas fa-cloud-rain", 57: "fas fa-cloud-rain",
            61: "fas fa-cloud-rain", 63: "fas fa-cloud-showers-heavy", 65: "fas fa-cloud-showers-heavy",
            66: "fas fa-snowflake", 67: "fas fa-snowflake", 71: "fas fa-snowflake",
            73: "fas fa-snowflake", 75: "fas fa-snowflake", 77: "fas fa-snowflake",
            80: "fas fa-cloud-showers-heavy", 81: "fas fa-cloud-showers-heavy",
            82: "fas fa-cloud-showers-heavy", 85: "fas fa-snowflake", 86: "fas fa-snowflake",
            95: "fas fa-bolt", 96: "fas fa-bolt", 99: "fas fa-bolt"
        };
        
        return iconMap[weatherCode] || "fas fa-cloud";
    }

    async function loadWeatherForAllCities() {
        const promises = cities.map(async (city) => {
            try {
                const weatherData = await getWeatherByCoords(city.coords.lat, city.coords.lon);
                
                city.currentTemp = weatherData.current.temperature_2m;
                city.currentWeather = getWeatherDescription(weatherData.current.weather_code);
                city.weatherData = weatherData;
                city.lastUpdated = Date.now();
                
                return city;
            } catch (error) {
                return city;
            }
        });
        
        await Promise.all(promises);
        updateCitiesList();
    }

    async function selectCity(cityId) {
        const city = cities.find(c => c.id === cityId);
        
        if (!city) {
            return;
        }
        
        currentCityId = cityId;
        saveToStorage();
        updateCitiesList();
        
        elements.forecastCards.innerHTML = `
            <div class="loading-forecast">
                <div class="spinner small"></div>
                <p>Загрузка прогноза...</p>
            </div>
        `;
        
        try {
            let weatherData = city.weatherData;
            
            if (!weatherData) {
                weatherData = await getWeatherByCoords(city.coords.lat, city.coords.lon);
                city.weatherData = weatherData;
            }
            
            displayForecast(city, weatherData);
            
        } catch (error) {
            elements.forecastCards.innerHTML = `
                <div class="error-forecast">
                    <i class="fas fa-exclamation-triangle"></i>
                    <p>Не удалось загрузить прогноз погоды</p>
                </div>
            `;
        }
    }

    async function addCity(cityName) {
        const existingCity = cities.find(c => 
            !c.isCurrentLocation && c.name.toLowerCase() === cityName.toLowerCase()
        );
        
        if (existingCity) {
            showCityError('Этот город уже добавлен');
            return;
        }
        
        try {
            const cityData = await searchCity(cityName);
            const weatherData = await getWeatherByCoords(cityData.lat, cityData.lon);
            
            const city = {
                id: 'city_' + Date.now(),
                name: cityData.name,
                isCurrentLocation: false,
                coords: { lat: cityData.lat, lon: cityData.lon },
                currentTemp: weatherData.current.temperature_2m,
                currentWeather: getWeatherDescription(weatherData.current.weather_code),
                weatherData: weatherData,
                lastUpdated: Date.now()
            };
            
            cities.push(city);
            
            if (cities.length === 1) {
                currentCityId = city.id;
            }
            
            saveToStorage();
            updateCitiesList();
            
            if (currentCityId === city.id) {
                await selectCity(city.id);
            }
            
            return city;
            
        } catch (error) {
            throw error;
        }
    }

    function removeCity(cityId) {
        const city = cities.find(c => c.id === cityId);
        if (city && city.isCurrentLocation) {
            showNotification('Нельзя удалить текущее местоположение', 'error');
            return;
        }
        
        cities = cities.filter(c => c.id !== cityId);
        
        if (currentCityId === cityId) {
            currentCityId = cities.length > 0 ? cities[0].id : null;
        }
        
        saveToStorage();
        updateCitiesList();
        
        if (currentCityId) {
            selectCity(currentCityId);
        } else {
            elements.forecastCards.innerHTML = '';
            elements.currentCityTitle.textContent = 'Добавьте город для просмотра погоды';
            showAddCityModal();
        }
    }

    async function refreshWeather() {
        if (isLoading) return;
        
        isLoading = true;
        
        const originalHtml = elements.refreshBtn.innerHTML;
        elements.refreshBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Обновление...';
        elements.refreshBtn.disabled = true;
        
        try {
            await loadWeatherForAllCities();
            
            if (currentCityId) {
                await selectCity(currentCityId);
            }
            
            showNotification('Данные о погоде обновлены');
            
        } catch (error) {
            showNotification('Не удалось обновить данные', 'error');
        } finally {
            isLoading = false;
            elements.refreshBtn.innerHTML = originalHtml;
            elements.refreshBtn.disabled = false;
        }
    }

    function retryLoading() {
        initApp();
    }

    function saveToStorage() {
        try {
            const citiesToSave = cities.map(city => ({
                id: city.id,
                name: city.name,
                isCurrentLocation: city.isCurrentLocation,
                coords: city.coords,
                currentTemp: city.currentTemp,
                currentWeather: city.currentWeather,
                lastUpdated: city.lastUpdated
            }));
            
            localStorage.setItem('weather_app_cities', JSON.stringify(citiesToSave));
            
            if (currentCityId) {
                localStorage.setItem('weather_app_current_city', currentCityId);
            }
            
        } catch (error) {
        }
    }

    function loadFromStorage() {
        try {
            const citiesJson = localStorage.getItem('weather_app_cities');
            if (citiesJson) {
                cities = JSON.parse(citiesJson);
            }
            
            currentCityId = localStorage.getItem('weather_app_current_city');
            
        } catch (error) {
            cities = [];
            currentCityId = null;
        }
    }

    function saveGeolocationDenied() {
        try {
            localStorage.setItem('weather_app_geo_denied', 'true');
        } catch (error) {
        }
    }

    function wasGeolocationDenied() {
        try {
            return localStorage.getItem('weather_app_geo_denied') === 'true';
        } catch (error) {
            return false;
        }
    }

    function showLoading() {
        elements.loadingState.classList.remove('hidden');
        elements.errorState.classList.add('hidden');
        elements.appInterface.classList.add('hidden');
        elements.geoPromptState.classList.add('hidden');
    }

    function showError(message) {
        elements.errorMessage.textContent = message;
        elements.loadingState.classList.add('hidden');
        elements.errorState.classList.remove('hidden');
        elements.appInterface.classList.add('hidden');
        elements.geoPromptState.classList.add('hidden');
    }

    function showAppInterface() {
        elements.loadingState.classList.add('hidden');
        elements.errorState.classList.add('hidden');
        elements.geoPromptState.classList.add('hidden');
        elements.appInterface.classList.remove('hidden');
    }

    function updateCitiesList() {
        elements.citiesList.innerHTML = '';
        
        cities.forEach(city => {
            const cityElement = createCityElement(city, city.id === currentCityId);
            elements.citiesList.appendChild(cityElement);
        });
    }

    function createCityElement(city, isActive) {
        const cityCard = document.createElement('div');
        cityCard.className = `city-card ${isActive ? 'active' : ''}`;
        cityCard.dataset.cityId = city.id;
        
        const date = new Date();
        const formattedDate = date.toLocaleDateString('ru-RU', {
            weekday: 'short',
            day: 'numeric',
            month: 'short'
        });
        
        cityCard.innerHTML = `
            <div class="city-card-header">
                <div>
                    <div class="city-name">${city.name}</div>
                    ${city.isCurrentLocation ? '<span class="current-location-badge">Текущее местоположение</span>' : ''}
                </div>
                ${!city.isCurrentLocation ? '<button class="delete-city-btn"><i class="fas fa-times"></i></button>' : ''}
            </div>
            <div class="city-temp">${Math.round(city.currentTemp)}°C</div>
            <div class="city-weather">${city.currentWeather}</div>
            <div class="city-date">${formattedDate}</div>
        `;
        
        cityCard.addEventListener('click', (e) => {
            if (!e.target.closest('.delete-city-btn')) {
                selectCity(city.id);
            }
        });
        
        if (!city.isCurrentLocation) {
            const deleteBtn = cityCard.querySelector('.delete-city-btn');
            deleteBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                removeCity(city.id);
            });
        }
        
        return cityCard;
    }

    function displayForecast(city, weatherData) {
        const cityText = city.isCurrentLocation ? 'Текущее местоположение' : city.name;
        elements.currentCityTitle.textContent = `Погода в ${cityText}`;
        
        elements.forecastCards.innerHTML = '';
        
        for (let i = 0; i < 3; i++) {
            const forecastCard = createForecastCard(weatherData, i);
            elements.forecastCards.appendChild(forecastCard);
        }
    }

    function createForecastCard(weatherData, dayIndex) {
        const card = document.createElement('div');
        card.className = 'forecast-card';
        
        const dayData = {
            date: new Date(weatherData.daily.time[dayIndex]),
            maxTemp: weatherData.daily.temperature_2m_max[dayIndex],
            minTemp: weatherData.daily.temperature_2m_min[dayIndex],
            feelsLikeMax: weatherData.daily.apparent_temperature_max[dayIndex],
            feelsLikeMin: weatherData.daily.apparent_temperature_min[dayIndex],
            weatherCode: weatherData.daily.weather_code[dayIndex],
            precipitation: weatherData.daily.precipitation_sum[dayIndex],
            windSpeed: weatherData.daily.wind_speed_10m_max[dayIndex]
        };
        
        let dayName;
        if (dayIndex === 0) {
            dayName = 'Сегодня';
        } else if (dayIndex === 1) {
            dayName = 'Завтра';
        } else {
            const days = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
            dayName = days[dayData.date.getDay()];
        }
        
        const weatherDescription = getWeatherDescription(dayData.weatherCode);
        const weatherIcon = getWeatherIcon(dayData.weatherCode);
        
        card.innerHTML = `
            <div class="forecast-date">${dayName}</div>
            <div class="forecast-icon">
                <i class="${weatherIcon}"></i>
            </div>
            <div class="forecast-temp">${Math.round(dayData.maxTemp)}°C</div>
            <div class="forecast-description">${weatherDescription}</div>
            <div class="forecast-details">
                <div class="detail-item">
                    <div class="detail-value">${Math.round(dayData.feelsLikeMax)}°C</div>
                    <div class="detail-label">Ощущается</div>
                </div>
                <div class="detail-item">
                    <div class="detail-value">${Math.round(dayData.minTemp)}°C</div>
                    <div class="detail-label">Мин. темп.</div>
                </div>
                <div class="detail-item">
                    <div class="detail-value">${Math.round(dayData.windSpeed)} м/с</div>
                    <div class="detail-label">Ветер</div>
                </div>
                <div class="detail-item">
                    <div class="detail-value">${dayData.precipitation || 0} мм</div>
                    <div class="detail-label">Осадки</div>
                </div>
            </div>
        `;
        
        return card;
    }

    function showAddCityModal() {
        elements.addCityModal.classList.remove('hidden');
        elements.modalOverlay.classList.remove('hidden');
        elements.cityInput.focus();
        clearCityInput();
    }

    function hideAddCityModal() {
        elements.addCityModal.classList.add('hidden');
        elements.modalOverlay.classList.add('hidden');
        clearCityInput();
    }

    function clearCityInput() {
        elements.cityInput.value = '';
        elements.autocompleteList.innerHTML = '';
        elements.cityError.classList.add('hidden');
        elements.cityError.textContent = '';
    }

    async function handleCityInput(query) {
        if (query.length < 2) {
            elements.autocompleteList.innerHTML = '';
            return;
        }
        
        const suggestions = await searchCitiesAutocomplete(query);
        showAutocomplete(suggestions);
    }

    function showAutocomplete(suggestions) {
        elements.autocompleteList.innerHTML = '';
        
        if (suggestions.length === 0) {
            return;
        }
        
        suggestions.forEach(city => {
            const item = document.createElement('div');
            item.className = 'autocomplete-item';
            item.textContent = city;
            item.addEventListener('click', () => {
                elements.cityInput.value = city;
                elements.autocompleteList.innerHTML = '';
            });
            elements.autocompleteList.appendChild(item);
        });
    }

    async function handleSaveCity() {
        const cityName = elements.cityInput.value.trim();
        
        if (!cityName) {
            showCityError('Введите название города');
            return;
        }
        
        elements.autocompleteList.innerHTML = '';
        
        elements.saveCityBtn.disabled = true;
        elements.saveCityBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Добавление...';
        
        try {
            await addCity(cityName);
            hideAddCityModal();
            showNotification(`Город "${cityName}" добавлен`);
            
        } catch (error) {
            showCityError(error.message || 'Не удалось добавить город. Проверьте название.');
        } finally {
            elements.saveCityBtn.disabled = false;
            elements.saveCityBtn.innerHTML = 'Добавить';
        }
    }

    function showCityError(message) {
        if (message) {
            elements.cityError.textContent = message;
            elements.cityError.classList.remove('hidden');
        } else {
            elements.cityError.classList.add('hidden');
        }
    }

    function showNotification(message, type = 'success') {
        const notification = document.createElement('div');
        notification.className = 'notification';
        
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 12px 20px;
            background-color: ${type === 'error' ? '#e74c3c' : '#2ecc71'};
            color: white;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            z-index: 1000;
            animation: slideIn 0.3s ease;
            font-family: 'Inter', sans-serif;
            font-weight: 500;
        `;
        
        notification.textContent = message;
        
        document.body.appendChild(notification);
        
        setTimeout(() => {
            notification.style.animation = 'slideOut 0.3s ease';
            setTimeout(() => {
                if (notification.parentNode) {
                    notification.parentNode.removeChild(notification);
                }
            }, 300);
        }, 3000);
    }

    const style = document.createElement('style');
    style.textContent = `
        @keyframes slideIn {
            from {
                transform: translateX(100%);
                opacity: 0;
            }
            to {
                transform: translateX(0);
                opacity: 1;
            }
        }
        
        @keyframes slideOut {
            from {
                transform: translateX(0);
                opacity: 1;
            }
            to {
                transform: translateX(100%);
                opacity: 0;
            }
        }
        
        .loading-forecast {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 3rem;
            grid-column: 1 / -1;
            text-align: center;
        }
        
        .spinner.small {
            width: 40px;
            height: 40px;
            border: 3px solid #f3f3f3;
            border-top: 3px solid #3498db;
            border-radius: 50%;
            animation: spin 1s linear infinite;
            margin-bottom: 1rem;
        }
        
        .error-forecast {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 3rem;
            color: #e74c3c;
            grid-column: 1 / -1;
            text-align: center;
        }
        
        .error-forecast i {
            font-size: 3rem;
            margin-bottom: 1rem;
        }
        
        @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
        }
    `;

    document.head.appendChild(style);

    window.refreshWeather = refreshWeather;
    window.retryLoading = retryLoading;

    cacheElements();
    setupEventListeners();
    initApp();
});