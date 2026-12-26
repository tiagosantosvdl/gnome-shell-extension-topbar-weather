// The real library, except for Info: it asks the weather services on the internet.
import GWeather from 'gi://GWeather?version=4.0';

import { FakeInfo } from './info.js';

export default {
    Info: FakeInfo,
    Location: GWeather.Location,
    Provider: GWeather.Provider,
    TemperatureUnit: GWeather.TemperatureUnit,
};
