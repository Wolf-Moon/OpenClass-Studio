/** Styling only: never changes overflow or intercepts wheel/touch input. */
export const hiddenScrollbarCSS = '*{scrollbar-width:none!important;-ms-overflow-style:none!important}*::-webkit-scrollbar{display:none!important;width:0!important;height:0!important}';
export const hiddenScrollbarStyle = '<style data-openclass-hide-scrollbars>'+hiddenScrollbarCSS+'</style>';
