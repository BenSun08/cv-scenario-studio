// Whitelist the fields needed by the customer runtime. Never serialize the form.
export function configuration(input) {
  const {layout, language, multi, sensors, automatic, verifyDoor, service} = input
  const id = input.id.trim()
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,17}$/.test(id)) throw Error('订单号限 1–18 位字母、数字、短横线或下划线，首位为字母或数字。')
  if (!['solo-2','artic-4'].includes(layout)) throw Error('请选择车型。')
  if (!['zh-CN','en'].includes(language)) throw Error('请选择默认语言。')
  const supported = layout === 'solo-2' ? [2] : [2,3]
  for (const n of sensors) if (!supported.includes(n)) throw Error(n+' 号门不支持防夹。')
  if (automatic && (!service || !sensors.includes(2))) throw Error('自动关门需要启用自助开门，并为 2 号门配置防夹。')
  if (verifyDoor && !automatic) throw Error('关门验证流程需要先启用自动关门。')
  const seconds = n => Number.isInteger(n) && n >= 1 && n <= 30
  if (automatic && !seconds(input.delay)) throw Error('自动关门延时须为 1–30 秒的整数。')
  if (verifyDoor && !seconds(input.expected)) throw Error('流程预期须为 1–30 秒的整数。')
  return {id, layout, language, multi, service, sensors:[...sensors],
    delay:automatic ? input.delay : null, expected:verifyDoor ? input.expected : null}
}

export function customerHTML({prefix,suffix,assets}, order) {
  const vehicle = assets[order.layout]
  if (!vehicle) throw Error('缺少车型资源。')
  const payload = JSON.stringify({order,vehicle}).replaceAll('<','\\u003c')
  return prefix + payload + suffix
}
