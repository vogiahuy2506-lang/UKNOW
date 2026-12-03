import api from '../../../services/api';

const adminStatsApiService = {
  getOverview() {
    return api.get('/admin/stats/overview');
  },
  getTraffic(days = 30) {
    return api.get('/admin/stats/traffic', { params: { days } });
  },
};

export default adminStatsApiService;
