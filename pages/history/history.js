const nav = require('../../utils/nav');
const rangeService = require('../../services/range-service');
const trainingService = require('../../services/training-service');
const { formatRecord } = require('../../utils/record-view');
const { formatTrainingRecord } = require('../../utils/training-format');

const PAGE_SIZE = 20;

Page({
  data: {
    navTop: 0,
    navRowHeight: 44,
    navRight: 104,
    bodyTop: 80,
    bodyGap: 32,
    tab: 'range', // range | training
    // 音域测试记录
    loading: true,
    loadError: false,
    loadingMore: false,
    records: [],
    total: 0,
    hasMore: false,
    // 训练成绩记录
    tLoading: false,
    tError: false,
    tLoadingMore: false,
    tRecords: [],
    tTotal: 0,
    tHasMore: false,
    tLoaded: false,
    // 钢琴练习记录
    pLoading: false,
    pError: false,
    pLoadingMore: false,
    pRecords: [],
    pTotal: 0,
    pHasMore: false,
    pLoaded: false
  },

  onLoad() {
    const m = nav.getNavMetrics(44, 32);
    this.setData({
      navTop: m.navTop,
      navRowHeight: m.navRowHeight,
      navRight: m.navRight,
      bodyTop: m.bodyTop,
      bodyGap: m.bodyGap
    });
  },

  onShow() {
    wx.hideShareMenu({ menus: ['shareTimeline'] });
    this.reloadRange();
    if (this.data.tLoaded) this.reloadTraining();
    if (this.data.pLoaded) this.reloadPiano();
  },

  // ---------- 音域测试记录 ----------

  reloadRange() {
    this.setData({ loading: true, loadError: false });
    rangeService.listRecords(0, PAGE_SIZE).then((data) => {
      this.applyRange(data, 0);
    }).catch(() => {
      this.setData({ loading: false, loadError: true });
    });
  },

  applyRange(data, offset) {
    const incoming = (data.list || []).map(formatRecord);
    const records = offset === 0 ? incoming : this.data.records.concat(incoming);
    // 列表按时间倒序，下一条为更旧的记录，用于计算相对变化
    for (let i = 0; i < records.length; i++) {
      if (i + 1 < records.length) {
        const delta = records[i].semitones - records[i + 1].semitones;
        records[i].deltaText = delta > 0 ? '+' + delta : (delta < 0 ? String(delta) : '持平');
        records[i].deltaClass = delta > 0 ? 'delta-up' : (delta < 0 ? 'delta-down' : 'delta-flat');
      } else {
        records[i].deltaText = '';
        records[i].deltaClass = '';
      }
    }
    this.setData({
      loading: false,
      loadingMore: false,
      records: records,
      total: data.total || 0,
      hasMore: !!data.hasMore
    });
  },

  onRetry() {
    this.reloadRange();
  },

  // ---------- 训练成绩记录 ----------

  reloadTraining() {
    this.setData({ tLoading: true, tError: false });
    trainingService.listRecords(0, PAGE_SIZE).then((data) => {
      this.applyTraining(data, 0);
    }).catch(() => {
      this.setData({ tLoading: false, tError: true, tLoaded: true });
    });
  },

  applyTraining(data, offset) {
    const incoming = (data.list || []).map(formatTrainingRecord);
    const records = offset === 0 ? incoming : this.data.tRecords.concat(incoming);
    this.setData({
      tLoading: false,
      tLoadingMore: false,
      tLoaded: true,
      tRecords: records,
      tTotal: data.total || 0,
      tHasMore: !!data.hasMore
    });
  },

  onRetryTraining() {
    this.reloadTraining();
  },

  // ---------- 钢琴练习记录 ----------

  reloadPiano() {
    this.setData({ pLoading: true, pError: false });
    trainingService.listRecords(0, PAGE_SIZE, 'piano').then((data) => {
      this.applyPiano(data, 0);
    }).catch(() => {
      this.setData({ pLoading: false, pError: true, pLoaded: true });
    });
  },

  applyPiano(data, offset) {
    const incoming = (data.list || []).map(formatTrainingRecord);
    const records = offset === 0 ? incoming : this.data.pRecords.concat(incoming);
    this.setData({
      pLoading: false,
      pLoadingMore: false,
      pLoaded: true,
      pRecords: records,
      pTotal: data.total || 0,
      pHasMore: !!data.hasMore
    });
  },

  onRetryPiano() {
    this.reloadPiano();
  },

  // ---------- 交互 ----------

  onSwitchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (tab === this.data.tab) return;
    this.setData({ tab: tab });
    if (tab === 'training' && !this.data.tLoaded) {
      this.reloadTraining();
    }
    if (tab === 'piano' && !this.data.pLoaded) {
      this.reloadPiano();
    }
  },

  onReachBottom() {
    if (this.data.tab === 'range') {
      if (!this.data.hasMore || this.data.loading || this.data.loadingMore || this.data.loadError) return;
      this.setData({ loadingMore: true });
      rangeService.listRecords(this.data.records.length, PAGE_SIZE).then((data) => {
        this.applyRange(data, this.data.records.length);
      }).catch(() => {
        this.setData({ loadingMore: false });
        wx.showToast({ title: '载入失败，请重试', icon: 'none' });
      });
    } else if (this.data.tab === 'piano') {
      if (!this.data.pHasMore || this.data.pLoading || this.data.pLoadingMore || this.data.pError) return;
      this.setData({ pLoadingMore: true });
      trainingService.listRecords(this.data.pRecords.length, PAGE_SIZE, 'piano').then((data) => {
        this.applyPiano(data, this.data.pRecords.length);
      }).catch(() => {
        this.setData({ pLoadingMore: false });
        wx.showToast({ title: '载入失败，请重试', icon: 'none' });
      });
    } else {
      if (!this.data.tHasMore || this.data.tLoading || this.data.tLoadingMore || this.data.tError) return;
      this.setData({ tLoadingMore: true });
      trainingService.listRecords(this.data.tRecords.length, PAGE_SIZE).then((data) => {
        this.applyTraining(data, this.data.tRecords.length);
      }).catch(() => {
        this.setData({ tLoadingMore: false });
        wx.showToast({ title: '载入失败，请重试', icon: 'none' });
      });
    }
  },

  onDeleteRange(e) {
    const id = e.currentTarget.dataset.id;
    this.confirmRemove(rangeService, id, () => this.reloadRange());
  },

  onDeleteTraining(e) {
    const id = e.currentTarget.dataset.id;
    this.confirmRemove(trainingService, id, () => this.reloadTraining());
  },

  onDeletePiano(e) {
    const id = e.currentTarget.dataset.id;
    this.confirmRemove(trainingService, id, () => this.reloadPiano());
  },

  confirmRemove(service, id, after) {
    wx.showModal({
      title: '删除这条记录？',
      content: '删除后无法恢复',
      confirmText: '删除',
      confirmColor: '#FF7B6B',
      success: (res) => {
        if (!res.confirm) return;
        service.removeRecord(id).then(() => {
          wx.showToast({ title: '已删除', icon: 'success' });
          after();
        }).catch((err) => {
          wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' });
        });
      }
    });
  },

  onToggleDetail(e) {
    const index = e.currentTarget.dataset.index;
    const key = 'records[' + index + '].expanded';
    const patch = {};
    patch[key] = !this.data.records[index].expanded;
    this.setData(patch);
  },

  onStartTest() {
    wx.navigateTo({ url: '/pages/test/test' });
  },

  onGoTraining() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/index/index' })
    });
  },

  onBack() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/index/index' })
    });
  }
});
