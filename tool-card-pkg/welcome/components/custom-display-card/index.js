Component({
  data: {},
  lifetimes: {
    created() {
      if (wx && wx.modelContext && wx.modelContext.getContext && wx.modelContext.NotificationType) {
        const { NotificationType } = wx.modelContext;
        const modelCtx = wx.modelContext.getContext(this);

        modelCtx.on(NotificationType.Result, (data) => {
          if (data && data.result && data.result.structuredContent) {
            this.setData(data.result.structuredContent);
          }
        });
      } else {
        const { getWidgetContext, NotificationType } = wx.agentKit;
        const ctx = getWidgetContext(this);
        this._ctx = ctx;

        ctx.on('notification', event => {
          const message = event.data;
          if (message.type === NotificationType.Result) {
            const result = message.payload.result;
            if (result && result.structuredContent) {
              this.setData(result.structuredContent);
            }
          }
        });
      }
    }
  }
});
