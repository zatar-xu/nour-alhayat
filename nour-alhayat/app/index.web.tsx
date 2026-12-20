// Render the same home screen directly on the web entry route. A client-side
// redirect to the route-group path can leave Expo Router's static web root
// empty during hydration on GitHub Pages.
import Home from './(tabs)/index';

export default Home;
