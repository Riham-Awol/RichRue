export const colors = {
  cream: '#FAF7F0',
  creamDark: '#F2EDE2',
  white: '#FFFFFF',
  sage: '#4F7A5C',
  sageSoft: '#E7EFE8',
  sageLight: '#A9C2AE',
  chart: '#3F8A5A', // validated: lightness band, chroma floor, contrast vs white
  charcoal: '#2B2D2F',
  muted: '#6B6F72',
  border: '#E6E1D6',
  grid: '#ECE8DF',
};

export const theme = {
  token: {
    colorPrimary: colors.sage,
    colorInfo: colors.sage,
    colorInfoBg: '#EEF4EF',
    colorInfoBorder: '#D6E4D8',
    colorText: colors.charcoal,
    colorTextSecondary: colors.muted,
    colorBgLayout: colors.cream,
    colorBorder: colors.border,
    colorBorderSecondary: '#EFEAE0',
    borderRadius: 10,
    borderRadiusLG: 14,
    fontFamily: "Inter, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
    boxShadowTertiary: '0 1px 2px rgba(43,45,47,0.04), 0 2px 8px rgba(43,45,47,0.05)',
  },
  components: {
    Layout: { siderBg: colors.white, headerBg: colors.cream, bodyBg: colors.cream },
    Menu: { itemSelectedBg: colors.sageSoft, itemSelectedColor: colors.sage, itemBorderRadius: 10 },
    Card: { paddingLG: 20 },
    Button: { primaryShadow: 'none' },
  },
};
