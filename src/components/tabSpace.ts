import { createContext } from 'react';

/** 底部導覽列浮在頁面上方,分頁內的頁面要在底部多留這麼高的空間(由分頁的 _layout 提供,其他頁面為 0) */
export const TabSpace = createContext(0);

/** 導覽列底板的高度(pt),和 TabBar 的 BAR_H 相同 */
export const TAB_BAR_H = 268 / 3;
