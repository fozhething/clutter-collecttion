export enum LayerType {
    UI = 'LayerUI',
    PopUp = 'LayerPopUp',
    Dialog = 'LayerDialog',
    Notify = 'LayerNotify',
}

export enum UIID {
    LoadingLayer = 'LoadingLayer',
    HomeLayer = 'HomeLayer',
    LevelLayer = 'LevelLayer',
    GameLayer = 'GameLayer',
    AlbumLayer = 'AlbumLayer',
    Guide = 'Guide',
    GMLayer = 'GMLayer',

    // Popups
    AddEnergyPopup = 'AddEnergyPopup',
    ComingSoonPopup = 'ComingSoonPopup',
    FailPopup = 'FailPopup',
    FeedbackPopup = 'FeedbackPopup',
    FillBasketTipPopup = 'FillBasketTipPopup',
    FirstPromptPopup = 'FirstPromptPopup',
    Level2TipPopup = 'Level2TipPopup',
    PhotoPopup = 'PhotoPopup',
    RankPopup = 'RankPopup',
    ReminderCommonPopup = 'ReminderCommonPopup',
    SetPopup = 'SetPopup',
    SidebarPopup = 'SidebarPopup',
    StarStandardPopup = 'StarStandardPopup',
    WinPopup = 'WinPopup',
}

export interface UIConfigItem {
    layer: LayerType;
    bundle: string;
    prefab: string;
}

export const GameUIConfig: Record<UIID, UIConfigItem> = {
    [UIID.LoadingLayer]: { layer: LayerType.UI, bundle: 'resources', prefab: 'prefab/LoadingLayer' },
    [UIID.HomeLayer]: { layer: LayerType.UI, bundle: 'assets_bundle', prefab: 'prefab/layer/HomeLayer' },
    [UIID.LevelLayer]: { layer: LayerType.UI, bundle: 'assets_bundle', prefab: 'prefab/layer/LevelLayer' },
    [UIID.GameLayer]: { layer: LayerType.UI, bundle: 'assets_bundle', prefab: 'prefab/layer/GameLayer' },
    [UIID.AlbumLayer]: { layer: LayerType.UI, bundle: 'assets_bundle', prefab: 'prefab/layer/AlbumLayer' },
    [UIID.Guide]: { layer: LayerType.Dialog, bundle: 'assets_bundle', prefab: 'prefab/layer/Guide' },
    [UIID.GMLayer]: { layer: LayerType.PopUp, bundle: 'assets_bundle', prefab: 'prefab/layer/GMLayer' },

    [UIID.AddEnergyPopup]: { layer: LayerType.PopUp, bundle: 'assets_bundle', prefab: 'prefab/popup/AddEnergyPopup' },
    [UIID.ComingSoonPopup]: { layer: LayerType.PopUp, bundle: 'assets_bundle', prefab: 'prefab/popup/ComingSoonPopup' },
    [UIID.FailPopup]: { layer: LayerType.PopUp, bundle: 'assets_bundle', prefab: 'prefab/popup/FailPopup' },
    [UIID.FeedbackPopup]: { layer: LayerType.PopUp, bundle: 'assets_bundle', prefab: 'prefab/popup/FeedbackPopup' },
    [UIID.FillBasketTipPopup]: { layer: LayerType.PopUp, bundle: 'assets_bundle', prefab: 'prefab/popup/FillBasketTipPopup' },
    [UIID.FirstPromptPopup]: { layer: LayerType.PopUp, bundle: 'assets_bundle', prefab: 'prefab/popup/FirstPromptPopup' },
    [UIID.Level2TipPopup]: { layer: LayerType.PopUp, bundle: 'assets_bundle', prefab: 'prefab/popup/Level2TipPopup' },
    [UIID.PhotoPopup]: { layer: LayerType.PopUp, bundle: 'assets_bundle', prefab: 'prefab/popup/PhotoPopup' },
    [UIID.RankPopup]: { layer: LayerType.PopUp, bundle: 'assets_bundle', prefab: 'prefab/popup/RankPopup' },
    [UIID.ReminderCommonPopup]: { layer: LayerType.Dialog, bundle: 'assets_bundle', prefab: 'prefab/popup/ReminderCommonPopup' },
    [UIID.SetPopup]: { layer: LayerType.PopUp, bundle: 'assets_bundle', prefab: 'prefab/popup/SetPopup' },
    [UIID.SidebarPopup]: { layer: LayerType.PopUp, bundle: 'assets_bundle', prefab: 'prefab/popup/SidebarPopup' },
    [UIID.StarStandardPopup]: { layer: LayerType.PopUp, bundle: 'assets_bundle', prefab: 'prefab/popup/StarStandardPopup' },
    [UIID.WinPopup]: { layer: LayerType.PopUp, bundle: 'assets_bundle', prefab: 'prefab/popup/WinPopup' },
};
