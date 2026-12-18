package dev.salamiclient.music.audio;

import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;

/**
 * Reiner Java-MP3-Decoder (MPEG-1/2/2.5 Layer III) ohne Abhängigkeiten,
 * portiert von minimp3 (CC0), https://github.com/lieff/minimp3 – Gleitkomma-Variante ohne SIMD.
 * Layer I/II werden übersprungen. Nicht threadsicher je Instanz, aber mehrere Instanzen
 * dürfen gleichzeitig laufen (kein veränderlicher statischer Zustand).
 */
public final class Mp3Decoder {
	/** Höchstzahl Samples (alle Kanäle zusammen), die ein Frame liefert: 1152 × 2. */
	public static final int MAX_SAMPLES_PER_FRAME = 2304;

	private static final int BUF_SIZE = 16384;
	private static final int HDR_SIZE = 4;
	private static final int MAX_FREE_FORMAT_FRAME_SIZE = 2304;
	private static final int MAX_FRAME_SYNC_MATCHES = 10;
	private static final int MAX_BITRESERVOIR_BYTES = 511;
	private static final int SHORT_BLOCK_TYPE = 2;
	private static final int STOP_BLOCK_TYPE = 3;
	/** Solange der Stream nicht zu Ende ist, bleibt bei der Sync-Suche so viel Vorlauf im Puffer (3 Free-Format-Frames). */
	private static final int SCAN_RESERVE = 3 * MAX_FREE_FORMAT_FRAME_SIZE + 16;

	// ---- Tabellen (unverändert aus minimp3.h) ----

	private static final int[] G_HZ = { 44100, 48000, 32000 };
	private static final int[][][] HALFRATE = {
		{ { 0,4,8,12,16,20,24,28,32,40,48,56,64,72,80 }, { 0,4,8,12,16,20,24,28,32,40,48,56,64,72,80 }, { 0,16,24,28,32,40,48,56,64,72,80,88,96,112,128 } },
		{ { 0,16,20,24,28,32,40,48,56,64,80,96,112,128,160 }, { 0,16,24,28,32,40,48,56,64,80,96,112,128,160,192 }, { 0,16,32,48,64,80,96,112,128,144,160,176,192,208,224 } },
	};
	private static final int[][] SCF_LONG = {
		{ 6,6,6,6,6,6,8,10,12,14,16,20,24,28,32,38,46,52,60,68,58,54,0 },
		{ 12,12,12,12,12,12,16,20,24,28,32,40,48,56,64,76,90,2,2,2,2,2,0 },
		{ 6,6,6,6,6,6,8,10,12,14,16,20,24,28,32,38,46,52,60,68,58,54,0 },
		{ 6,6,6,6,6,6,8,10,12,14,16,18,22,26,32,38,46,54,62,70,76,36,0 },
		{ 6,6,6,6,6,6,8,10,12,14,16,20,24,28,32,38,46,52,60,68,58,54,0 },
		{ 4,4,4,4,4,4,6,6,8,8,10,12,16,20,24,28,34,42,50,54,76,158,0 },
		{ 4,4,4,4,4,4,6,6,6,8,10,12,16,18,22,28,34,40,46,54,54,192,0 },
		{ 4,4,4,4,4,4,6,6,8,10,12,16,20,24,30,38,46,56,68,84,102,26,0 }
	};
	private static final int[][] SCF_SHORT = {
		{ 4,4,4,4,4,4,4,4,4,6,6,6,8,8,8,10,10,10,12,12,12,14,14,14,18,18,18,24,24,24,30,30,30,40,40,40,18,18,18,0 },
		{ 8,8,8,8,8,8,8,8,8,12,12,12,16,16,16,20,20,20,24,24,24,28,28,28,36,36,36,2,2,2,2,2,2,2,2,2,26,26,26,0 },
		{ 4,4,4,4,4,4,4,4,4,6,6,6,6,6,6,8,8,8,10,10,10,14,14,14,18,18,18,26,26,26,32,32,32,42,42,42,18,18,18,0 },
		{ 4,4,4,4,4,4,4,4,4,6,6,6,8,8,8,10,10,10,12,12,12,14,14,14,18,18,18,24,24,24,32,32,32,44,44,44,12,12,12,0 },
		{ 4,4,4,4,4,4,4,4,4,6,6,6,8,8,8,10,10,10,12,12,12,14,14,14,18,18,18,24,24,24,30,30,30,40,40,40,18,18,18,0 },
		{ 4,4,4,4,4,4,4,4,4,4,4,4,6,6,6,8,8,8,10,10,10,12,12,12,14,14,14,18,18,18,22,22,22,30,30,30,56,56,56,0 },
		{ 4,4,4,4,4,4,4,4,4,4,4,4,6,6,6,6,6,6,10,10,10,12,12,12,14,14,14,16,16,16,20,20,20,26,26,26,66,66,66,0 },
		{ 4,4,4,4,4,4,4,4,4,4,4,4,6,6,6,8,8,8,12,12,12,16,16,16,20,20,20,26,26,26,34,34,34,42,42,42,12,12,12,0 }
	};
	private static final int[][] SCF_MIXED = {
		{ 6,6,6,6,6,6,6,6,6,8,8,8,10,10,10,12,12,12,14,14,14,18,18,18,24,24,24,30,30,30,40,40,40,18,18,18,0 },
		{ 12,12,12,4,4,4,8,8,8,12,12,12,16,16,16,20,20,20,24,24,24,28,28,28,36,36,36,2,2,2,2,2,2,2,2,2,26,26,26,0 },
		{ 6,6,6,6,6,6,6,6,6,6,6,6,8,8,8,10,10,10,14,14,14,18,18,18,26,26,26,32,32,32,42,42,42,18,18,18,0 },
		{ 6,6,6,6,6,6,6,6,6,8,8,8,10,10,10,12,12,12,14,14,14,18,18,18,24,24,24,32,32,32,44,44,44,12,12,12,0 },
		{ 6,6,6,6,6,6,6,6,6,8,8,8,10,10,10,12,12,12,14,14,14,18,18,18,24,24,24,30,30,30,40,40,40,18,18,18,0 },
		{ 4,4,4,4,4,4,6,6,4,4,4,6,6,6,8,8,8,10,10,10,12,12,12,14,14,14,18,18,18,22,22,22,30,30,30,56,56,56,0 },
		{ 4,4,4,4,4,4,6,6,4,4,4,6,6,6,6,6,6,10,10,10,12,12,12,14,14,14,16,16,16,20,20,20,26,26,26,66,66,66,0 },
		{ 4,4,4,4,4,4,6,6,4,4,4,6,6,6,8,8,8,12,12,12,16,16,16,20,20,20,26,26,26,34,34,34,42,42,42,12,12,12,0 }
	};
	private static final float[] EXPFRAC = { 9.31322575e-10f,7.83145814e-10f,6.58544508e-10f,5.53767716e-10f };
	private static final int[][] SCF_PARTITIONS = {
		{ 6,5,5, 5,6,5,5,5,6,5, 7,3,11,10,0,0, 7, 7, 7,0, 6, 6,6,3, 8, 8,5,0 },
		{ 8,9,6,12,6,9,9,9,6,9,12,6,15,18,0,0, 6,15,12,0, 6,12,9,6, 6,18,9,0 },
		{ 9,9,6,12,9,9,9,9,9,9,12,6,18,18,0,0,12,12,12,0,12, 9,9,6,15,12,9,0 }
	};
	private static final int[] SCFC_DECODE = { 0,1,2,3, 12,5,6,7, 9,10,11,13, 14,15,18,19 };
	private static final int[] MOD = { 5,5,4,4,5,5,4,1,4,3,1,1,5,6,6,1,4,4,4,1,4,3,1,1 };
	private static final int[] PREAMP = { 1,1,1,1,2,2,3,3,3,2 };
	private static final float[] POW43 = {
		0,-1,-2.519842f,-4.326749f,-6.349604f,-8.549880f,-10.902724f,-13.390518f,-16.000000f,-18.720754f,-21.544347f,-24.463781f,-27.473142f,-30.567351f,-33.741992f,-36.993181f,
		0,1,2.519842f,4.326749f,6.349604f,8.549880f,10.902724f,13.390518f,16.000000f,18.720754f,21.544347f,24.463781f,27.473142f,30.567351f,33.741992f,36.993181f,40.317474f,43.711787f,47.173345f,50.699631f,54.288352f,57.937408f,61.644865f,65.408941f,69.227979f,73.100443f,77.024898f,81.000000f,85.024491f,89.097188f,93.216975f,97.382800f,101.593667f,105.848633f,110.146801f,114.487321f,118.869381f,123.292209f,127.755065f,132.257246f,136.798076f,141.376907f,145.993119f,150.646117f,155.335327f,160.060199f,164.820202f,169.614826f,174.443577f,179.305980f,184.201575f,189.129918f,194.090580f,199.083145f,204.107210f,209.162385f,214.248292f,219.364564f,224.510845f,229.686789f,234.892058f,240.126328f,245.389280f,250.680604f,256.000000f,261.347174f,266.721841f,272.123723f,277.552547f,283.008049f,288.489971f,293.998060f,299.532071f,305.091761f,310.676898f,316.287249f,321.922592f,327.582707f,333.267377f,338.976394f,344.709550f,350.466646f,356.247482f,362.051866f,367.879608f,373.730522f,379.604427f,385.501143f,391.420496f,397.362314f,403.326427f,409.312672f,415.320884f,421.350905f,427.402579f,433.475750f,439.570269f,445.685987f,451.822757f,457.980436f,464.158883f,470.357960f,476.577530f,482.817459f,489.077615f,495.357868f,501.658090f,507.978156f,514.317941f,520.677324f,527.056184f,533.454404f,539.871867f,546.308458f,552.764065f,559.238575f,565.731879f,572.243870f,578.774440f,585.323483f,591.890898f,598.476581f,605.080431f,611.702349f,618.342238f,625.000000f,631.675540f,638.368763f,645.079578f
	};
	private static final short[] TABS = { 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
		785,785,785,785,784,784,784,784,513,513,513,513,513,513,513,513,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,
		-255,1313,1298,1282,785,785,785,785,784,784,784,784,769,769,769,769,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,290,288,
		-255,1313,1298,1282,769,769,769,769,529,529,529,529,529,529,529,529,528,528,528,528,528,528,528,528,512,512,512,512,512,512,512,512,290,288,
		-253,-318,-351,-367,785,785,785,785,784,784,784,784,769,769,769,769,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,819,818,547,547,275,275,275,275,561,560,515,546,289,274,288,258,
		-254,-287,1329,1299,1314,1312,1057,1057,1042,1042,1026,1026,784,784,784,784,529,529,529,529,529,529,529,529,769,769,769,769,768,768,768,768,563,560,306,306,291,259,
		-252,-413,-477,-542,1298,-575,1041,1041,784,784,784,784,769,769,769,769,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,-383,-399,1107,1092,1106,1061,849,849,789,789,1104,1091,773,773,1076,1075,341,340,325,309,834,804,577,577,532,532,516,516,832,818,803,816,561,561,531,531,515,546,289,289,288,258,
		-252,-429,-493,-559,1057,1057,1042,1042,529,529,529,529,529,529,529,529,784,784,784,784,769,769,769,769,512,512,512,512,512,512,512,512,-382,1077,-415,1106,1061,1104,849,849,789,789,1091,1076,1029,1075,834,834,597,581,340,340,339,324,804,833,532,532,832,772,818,803,817,787,816,771,290,290,290,290,288,258,
		-253,-349,-414,-447,-463,1329,1299,-479,1314,1312,1057,1057,1042,1042,1026,1026,785,785,785,785,784,784,784,784,769,769,769,769,768,768,768,768,-319,851,821,-335,836,850,805,849,341,340,325,336,533,533,579,579,564,564,773,832,578,548,563,516,321,276,306,291,304,259,
		-251,-572,-733,-830,-863,-879,1041,1041,784,784,784,784,769,769,769,769,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,-511,-527,-543,1396,1351,1381,1366,1395,1335,1380,-559,1334,1138,1138,1063,1063,1350,1392,1031,1031,1062,1062,1364,1363,1120,1120,1333,1348,881,881,881,881,375,374,359,373,343,358,341,325,791,791,1123,1122,-703,1105,1045,-719,865,865,790,790,774,774,1104,1029,338,293,323,308,-799,-815,833,788,772,818,803,816,322,292,307,320,561,531,515,546,289,274,288,258,
		-251,-525,-605,-685,-765,-831,-846,1298,1057,1057,1312,1282,785,785,785,785,784,784,784,784,769,769,769,769,512,512,512,512,512,512,512,512,1399,1398,1383,1367,1382,1396,1351,-511,1381,1366,1139,1139,1079,1079,1124,1124,1364,1349,1363,1333,882,882,882,882,807,807,807,807,1094,1094,1136,1136,373,341,535,535,881,775,867,822,774,-591,324,338,-671,849,550,550,866,864,609,609,293,336,534,534,789,835,773,-751,834,804,308,307,833,788,832,772,562,562,547,547,305,275,560,515,290,290,
		-252,-397,-477,-557,-622,-653,-719,-735,-750,1329,1299,1314,1057,1057,1042,1042,1312,1282,1024,1024,785,785,785,785,784,784,784,784,769,769,769,769,-383,1127,1141,1111,1126,1140,1095,1110,869,869,883,883,1079,1109,882,882,375,374,807,868,838,881,791,-463,867,822,368,263,852,837,836,-543,610,610,550,550,352,336,534,534,865,774,851,821,850,805,593,533,579,564,773,832,578,578,548,548,577,577,307,276,306,291,516,560,259,259,
		-250,-2107,-2507,-2764,-2909,-2974,-3007,-3023,1041,1041,1040,1040,769,769,769,769,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,-767,-1052,-1213,-1277,-1358,-1405,-1469,-1535,-1550,-1582,-1614,-1647,-1662,-1694,-1726,-1759,-1774,-1807,-1822,-1854,-1886,1565,-1919,-1935,-1951,-1967,1731,1730,1580,1717,-1983,1729,1564,-1999,1548,-2015,-2031,1715,1595,-2047,1714,-2063,1610,-2079,1609,-2095,1323,1323,1457,1457,1307,1307,1712,1547,1641,1700,1699,1594,1685,1625,1442,1442,1322,1322,-780,-973,-910,1279,1278,1277,1262,1276,1261,1275,1215,1260,1229,-959,974,974,989,989,-943,735,478,478,495,463,506,414,-1039,1003,958,1017,927,942,987,957,431,476,1272,1167,1228,-1183,1256,-1199,895,895,941,941,1242,1227,1212,1135,1014,1014,490,489,503,487,910,1013,985,925,863,894,970,955,1012,847,-1343,831,755,755,984,909,428,366,754,559,-1391,752,486,457,924,997,698,698,983,893,740,740,908,877,739,739,667,667,953,938,497,287,271,271,683,606,590,712,726,574,302,302,738,736,481,286,526,725,605,711,636,724,696,651,589,681,666,710,364,467,573,695,466,466,301,465,379,379,709,604,665,679,316,316,634,633,436,436,464,269,424,394,452,332,438,363,347,408,393,448,331,422,362,407,392,421,346,406,391,376,375,359,1441,1306,-2367,1290,-2383,1337,-2399,-2415,1426,1321,-2431,1411,1336,-2447,-2463,-2479,1169,1169,1049,1049,1424,1289,1412,1352,1319,-2495,1154,1154,1064,1064,1153,1153,416,390,360,404,403,389,344,374,373,343,358,372,327,357,342,311,356,326,1395,1394,1137,1137,1047,1047,1365,1392,1287,1379,1334,1364,1349,1378,1318,1363,792,792,792,792,1152,1152,1032,1032,1121,1121,1046,1046,1120,1120,1030,1030,-2895,1106,1061,1104,849,849,789,789,1091,1076,1029,1090,1060,1075,833,833,309,324,532,532,832,772,818,803,561,561,531,560,515,546,289,274,288,258,
		-250,-1179,-1579,-1836,-1996,-2124,-2253,-2333,-2413,-2477,-2542,-2574,-2607,-2622,-2655,1314,1313,1298,1312,1282,785,785,785,785,1040,1040,1025,1025,768,768,768,768,-766,-798,-830,-862,-895,-911,-927,-943,-959,-975,-991,-1007,-1023,-1039,-1055,-1070,1724,1647,-1103,-1119,1631,1767,1662,1738,1708,1723,-1135,1780,1615,1779,1599,1677,1646,1778,1583,-1151,1777,1567,1737,1692,1765,1722,1707,1630,1751,1661,1764,1614,1736,1676,1763,1750,1645,1598,1721,1691,1762,1706,1582,1761,1566,-1167,1749,1629,767,766,751,765,494,494,735,764,719,749,734,763,447,447,748,718,477,506,431,491,446,476,461,505,415,430,475,445,504,399,460,489,414,503,383,474,429,459,502,502,746,752,488,398,501,473,413,472,486,271,480,270,-1439,-1455,1357,-1471,-1487,-1503,1341,1325,-1519,1489,1463,1403,1309,-1535,1372,1448,1418,1476,1356,1462,1387,-1551,1475,1340,1447,1402,1386,-1567,1068,1068,1474,1461,455,380,468,440,395,425,410,454,364,467,466,464,453,269,409,448,268,432,1371,1473,1432,1417,1308,1460,1355,1446,1459,1431,1083,1083,1401,1416,1458,1445,1067,1067,1370,1457,1051,1051,1291,1430,1385,1444,1354,1415,1400,1443,1082,1082,1173,1113,1186,1066,1185,1050,-1967,1158,1128,1172,1097,1171,1081,-1983,1157,1112,416,266,375,400,1170,1142,1127,1065,793,793,1169,1033,1156,1096,1141,1111,1155,1080,1126,1140,898,898,808,808,897,897,792,792,1095,1152,1032,1125,1110,1139,1079,1124,882,807,838,881,853,791,-2319,867,368,263,822,852,837,866,806,865,-2399,851,352,262,534,534,821,836,594,594,549,549,593,593,533,533,848,773,579,579,564,578,548,563,276,276,577,576,306,291,516,560,305,305,275,259,
		-251,-892,-2058,-2620,-2828,-2957,-3023,-3039,1041,1041,1040,1040,769,769,769,769,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,256,-511,-527,-543,-559,1530,-575,-591,1528,1527,1407,1526,1391,1023,1023,1023,1023,1525,1375,1268,1268,1103,1103,1087,1087,1039,1039,1523,-604,815,815,815,815,510,495,509,479,508,463,507,447,431,505,415,399,-734,-782,1262,-815,1259,1244,-831,1258,1228,-847,-863,1196,-879,1253,987,987,748,-767,493,493,462,477,414,414,686,669,478,446,461,445,474,429,487,458,412,471,1266,1264,1009,1009,799,799,-1019,-1276,-1452,-1581,-1677,-1757,-1821,-1886,-1933,-1997,1257,1257,1483,1468,1512,1422,1497,1406,1467,1496,1421,1510,1134,1134,1225,1225,1466,1451,1374,1405,1252,1252,1358,1480,1164,1164,1251,1251,1238,1238,1389,1465,-1407,1054,1101,-1423,1207,-1439,830,830,1248,1038,1237,1117,1223,1148,1236,1208,411,426,395,410,379,269,1193,1222,1132,1235,1221,1116,976,976,1192,1162,1177,1220,1131,1191,963,963,-1647,961,780,-1663,558,558,994,993,437,408,393,407,829,978,813,797,947,-1743,721,721,377,392,844,950,828,890,706,706,812,859,796,960,948,843,934,874,571,571,-1919,690,555,689,421,346,539,539,944,779,918,873,932,842,903,888,570,570,931,917,674,674,-2575,1562,-2591,1609,-2607,1654,1322,1322,1441,1441,1696,1546,1683,1593,1669,1624,1426,1426,1321,1321,1639,1680,1425,1425,1305,1305,1545,1668,1608,1623,1667,1592,1638,1666,1320,1320,1652,1607,1409,1409,1304,1304,1288,1288,1664,1637,1395,1395,1335,1335,1622,1636,1394,1394,1319,1319,1606,1621,1392,1392,1137,1137,1137,1137,345,390,360,375,404,373,1047,-2751,-2767,-2783,1062,1121,1046,-2799,1077,-2815,1106,1061,789,789,1105,1104,263,355,310,340,325,354,352,262,339,324,1091,1076,1029,1090,1060,1075,833,833,788,788,1088,1028,818,818,803,803,561,561,531,531,816,771,546,546,289,274,288,258,
		-253,-317,-381,-446,-478,-509,1279,1279,-811,-1179,-1451,-1756,-1900,-2028,-2189,-2253,-2333,-2414,-2445,-2511,-2526,1313,1298,-2559,1041,1041,1040,1040,1025,1025,1024,1024,1022,1007,1021,991,1020,975,1019,959,687,687,1018,1017,671,671,655,655,1016,1015,639,639,758,758,623,623,757,607,756,591,755,575,754,559,543,543,1009,783,-575,-621,-685,-749,496,-590,750,749,734,748,974,989,1003,958,988,973,1002,942,987,957,972,1001,926,986,941,971,956,1000,910,985,925,999,894,970,-1071,-1087,-1102,1390,-1135,1436,1509,1451,1374,-1151,1405,1358,1480,1420,-1167,1507,1494,1389,1342,1465,1435,1450,1326,1505,1310,1493,1373,1479,1404,1492,1464,1419,428,443,472,397,736,526,464,464,486,457,442,471,484,482,1357,1449,1434,1478,1388,1491,1341,1490,1325,1489,1463,1403,1309,1477,1372,1448,1418,1433,1476,1356,1462,1387,-1439,1475,1340,1447,1402,1474,1324,1461,1371,1473,269,448,1432,1417,1308,1460,-1711,1459,-1727,1441,1099,1099,1446,1386,1431,1401,-1743,1289,1083,1083,1160,1160,1458,1445,1067,1067,1370,1457,1307,1430,1129,1129,1098,1098,268,432,267,416,266,400,-1887,1144,1187,1082,1173,1113,1186,1066,1050,1158,1128,1143,1172,1097,1171,1081,420,391,1157,1112,1170,1142,1127,1065,1169,1049,1156,1096,1141,1111,1155,1080,1126,1154,1064,1153,1140,1095,1048,-2159,1125,1110,1137,-2175,823,823,1139,1138,807,807,384,264,368,263,868,838,853,791,867,822,852,837,866,806,865,790,-2319,851,821,836,352,262,850,805,849,-2399,533,533,835,820,336,261,578,548,563,577,532,532,832,772,562,562,547,547,305,275,560,515,290,290,288,258 };
	private static final int[] TAB32 = { 130,162,193,209,44,28,76,140,9,9,9,9,9,9,9,9,190,254,222,238,126,94,157,157,109,61,173,205 };
	private static final int[] TAB33 = { 252,236,220,204,188,172,156,140,124,108,92,76,60,44,28,12 };
	private static final int[] TABINDEX = { 0,32,64,98,0,132,180,218,292,364,426,538,648,746,0,1126,1460,1460,1460,1460,1460,1460,1460,1460,1842,1842,1842,1842,1842,1842,1842,1842 };
	private static final int[] LINBITS = { 0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,2,3,4,6,8,10,13,4,5,6,7,8,9,11,13 };
	private static final float[] PAN = { 0,1,0.21132487f,0.78867513f,0.36602540f,0.63397460f,0.5f,0.5f,0.63397460f,0.36602540f,0.78867513f,0.21132487f,1,0 };
	private static final float[][] AA = {
		{0.85749293f,0.88174200f,0.94962865f,0.98331459f,0.99551782f,0.99916056f,0.99989920f,0.99999316f},
		{0.51449576f,0.47173197f,0.31337745f,0.18191320f,0.09457419f,0.04096558f,0.01419856f,0.00369997f}
	};
	private static final float[] TWID9 = {
		0.73727734f,0.79335334f,0.84339145f,0.88701083f,0.92387953f,0.95371695f,0.97629601f,0.99144486f,0.99904822f,0.67559021f,0.60876143f,0.53729961f,0.46174861f,0.38268343f,0.30070580f,0.21643961f,0.13052619f,0.04361938f
	};
	private static final float[] TWID3 = { 0.79335334f,0.92387953f,0.99144486f, 0.60876143f,0.38268343f,0.13052619f };
	private static final float[][] MDCT_WINDOW = {
		{ 0.99904822f,0.99144486f,0.97629601f,0.95371695f,0.92387953f,0.88701083f,0.84339145f,0.79335334f,0.73727734f,0.04361938f,0.13052619f,0.21643961f,0.30070580f,0.38268343f,0.46174861f,0.53729961f,0.60876143f,0.67559021f },
		{ 1,1,1,1,1,1,0.99144486f,0.92387953f,0.79335334f,0,0,0,0,0,0,0.13052619f,0.38268343f,0.60876143f }
	};
	private static final float[] SEC = {
		10.19000816f,0.50060302f,0.50241929f,3.40760851f,0.50547093f,0.52249861f,2.05778098f,0.51544732f,0.56694406f,1.48416460f,0.53104258f,0.64682180f,1.16943991f,0.55310392f,0.78815460f,0.97256821f,0.58293498f,1.06067765f,0.83934963f,0.62250412f,1.72244716f,0.74453628f,0.67480832f,5.10114861f
	};
	private static final float[] WIN = {
		-1,26,-31,208,218,401,-519,2063,2000,4788,-5517,7134,5959,35640,-39336,74992,
		-1,24,-35,202,222,347,-581,2080,1952,4425,-5879,7640,5288,33791,-41176,74856,
		-1,21,-38,196,225,294,-645,2087,1893,4063,-6237,8092,4561,31947,-43006,74630,
		-1,19,-41,190,227,244,-711,2085,1822,3705,-6589,8492,3776,30112,-44821,74313,
		-1,17,-45,183,228,197,-779,2075,1739,3351,-6935,8840,2935,28289,-46617,73908,
		-1,16,-49,176,228,153,-848,2057,1644,3004,-7271,9139,2037,26482,-48390,73415,
		-2,14,-53,169,227,111,-919,2032,1535,2663,-7597,9389,1082,24694,-50137,72835,
		-2,13,-58,161,224,72,-991,2001,1414,2330,-7910,9592,70,22929,-51853,72169,
		-2,11,-63,154,221,36,-1064,1962,1280,2006,-8209,9750,-998,21189,-53534,71420,
		-2,10,-68,147,215,2,-1137,1919,1131,1692,-8491,9863,-2122,19478,-55178,70590,
		-3,9,-73,139,208,-29,-1210,1870,970,1388,-8755,9935,-3300,17799,-56778,69679,
		-3,8,-79,132,200,-57,-1283,1817,794,1095,-8998,9966,-4533,16155,-58333,68692,
		-4,7,-85,125,189,-83,-1356,1759,605,814,-9219,9959,-5818,14548,-59838,67629,
		-4,7,-91,117,177,-106,-1428,1698,402,545,-9416,9916,-7154,12980,-61289,66494,
		-5,6,-97,111,163,-127,-1498,1634,185,288,-9585,9838,-8540,11455,-62684,65290
	};

	/** Seiteninformation eines Granules für einen Kanal. */
	private static final class GrInfo {
		int[] sfbtab;
		int part23Length, bigValues, scalefacCompress;
		int globalGain, blockType, mixedBlockFlag, nLongSfb, nShortSfb;
		final int[] tableSelect = new int[3], regionCount = new int[3], subblockGain = new int[3];
		int preflag, scalefacScale, count1Table, scfsi;
	}

	// ---- Eingabe ----

	private final InputStream in;
	private final byte[] buf = new byte[BUF_SIZE];
	private int pos, end;
	private boolean eof, started, firstFrame = true;

	// ---- Decoder-Zustand (mp3dec_t) ----

	private final float[] mdctOverlap = new float[2 * 9 * 32];
	private final float[] qmfState = new float[15 * 2 * 32];
	private int reserv, freeFormatBytes;
	private final byte[] header = new byte[4];
	private final byte[] reservBuf = new byte[MAX_BITRESERVOIR_BYTES];

	// ---- Arbeitsspeicher (mp3dec_scratch_t) ----

	private byte[] bsBuf;
	private int bsOff, bsPos, bsLimit;
	private final byte[] maindata = new byte[MAX_BITRESERVOIR_BYTES + MAX_FREE_FORMAT_FRAME_SIZE];
	private final GrInfo[] grInfo = { new GrInfo(), new GrInfo(), new GrInfo(), new GrInfo() };
	private final float[] grbuf = new float[2 * 576];
	private final float[] scf = new float[40];
	private final float[] syn = new float[(18 + 15) * 2 * 32];
	private final int[][] istPos = new int[2][40];
	private final int[] iscf = new int[40];
	private final int[] scfSize = new int[4];
	private final int[] maxBand = new int[3];
	private final float[] co = new float[9], si = new float[9];
	private final float[] tmp18 = new float[18];
	private final float[] dctT = new float[32];
	private final float[] synA = new float[4], synB = new float[4];
	private final short[] out = new short[MAX_SAMPLES_PER_FRAME];

	// Kopf-Bits des aktuellen Frames
	private boolean hMpeg1, hMsStereo, hIStereoBit, hMsBit;
	private int hMySampleRate;
	private int foundFrameBytes;

	private int sampleRate, channels;

	/** Liest aus dem Stream (wird nicht von selbst geschlossen). Überspringt ID3v2-Tags und Müll vor dem ersten Frame. */
	public Mp3Decoder(InputStream in) {
		if (in == null) {
			throw new NullPointerException("in");
		}
		this.in = in;
	}

	/** Abtastrate in Hz des zuletzt dekodierten Frames (0, bevor der erste Frame gelesen wurde). */
	public int sampleRate() {
		return sampleRate;
	}

	/** 1 oder 2 (0, bevor der erste Frame gelesen wurde). */
	public int channels() {
		return channels;
	}

	/**
	 * Dekodiert den nächsten Frame nach pcm (16 Bit, Kanäle verschachtelt L R L R …).
	 * @return Anzahl Samples PRO KANAL (z. B. 1152), 0 am Ende des Streams
	 */
	public int read(short[] pcm) throws IOException {
		if (!started) {
			started = true;
			skipId3v2();
		}
		for (;;) {
			int avail = end - pos;
			int frameSize = 0;
			if (avail > HDR_SIZE && header[0] == (byte) 0xff && hdrCompare(header, 0, buf, pos)) {
				// Schnellpfad: gleicher Kopf wie zuvor, nur den Folgekopf prüfen
				int fs = hdrFrameBytes(buf, pos, freeFormatBytes) + hdrPadding(buf, pos);
				if (fs + HDR_SIZE > avail && !eof) {
					fill();
					continue;
				}
				if (fs == avail || (fs + HDR_SIZE <= avail && hdrCompare(buf, pos, buf, pos + fs))) {
					frameSize = fs;
				}
			}
			int skip = 0;
			if (frameSize == 0) {
				// Neu synchronisieren – dafür den Puffer ganz füllen
				if (!eof && avail < BUF_SIZE) {
					fill();
					continue;
				}
				if (avail <= HDR_SIZE) {
					return 0;
				}
				resetState();
				int scanEnd = eof ? avail - HDR_SIZE : Math.min(avail - HDR_SIZE, avail - SCAN_RESERVE);
				int i = findFrame(buf, pos, avail, scanEnd);
				if (i < 0) {
					pos += eof ? avail : Math.max(1, scanEnd);
					continue;
				}
				frameSize = foundFrameBytes;
				if (i + frameSize > avail) {
					if (i == 0) {
						return 0;
					}
					pos += i;
					continue;
				}
				skip = i;
			}
			int hdr = pos + skip;
			pos = hdr + frameSize;
			int samples;
			try {
				samples = decodeFrame(buf, hdr, frameSize);
			} catch (IndexOutOfBoundsException e) {
				// kaputter Frame: Zustand verwerfen, weiter suchen
				resetState();
				samples = 0;
			}
			if (samples > 0) {
				int n = samples * channels;
				if (pcm.length < n) {
					throw new IllegalArgumentException("pcm zu klein: " + pcm.length + " < " + n);
				}
				System.arraycopy(out, 0, pcm, 0, n);
				return samples;
			}
		}
	}

	// ---- Puffer ----

	/** Schiebt den Rest nach vorn und liest einmal nach (mindestens 1 Byte oder Stream-Ende). */
	private void fill() throws IOException {
		if (pos > 0) {
			System.arraycopy(buf, pos, buf, 0, end - pos);
			end -= pos;
			pos = 0;
		}
		if (end >= buf.length) {
			return;
		}
		int n = in.read(buf, end, buf.length - end);
		if (n < 0) {
			eof = true;
		} else if (n == 0) {
			int b = in.read();
			if (b < 0) {
				eof = true;
			} else {
				buf[end++] = (byte) b;
			}
		} else {
			end += n;
		}
	}

	/** Überspringt ID3v2-Tags am Anfang (auch mehrere hintereinander). */
	private void skipId3v2() throws IOException {
		for (;;) {
			while (end - pos < 10 && !eof) {
				fill();
			}
			if (end - pos < 10 || buf[pos] != 'I' || buf[pos + 1] != 'D' || buf[pos + 2] != '3'
					|| ((buf[pos + 6] | buf[pos + 7] | buf[pos + 8] | buf[pos + 9]) & 0x80) != 0) {
				return;
			}
			long size = ((buf[pos + 6] & 0x7f) << 21) | ((buf[pos + 7] & 0x7f) << 14) | ((buf[pos + 8] & 0x7f) << 7) | (buf[pos + 9] & 0x7f);
			size += 10;
			if ((buf[pos + 5] & 0x10) != 0) {
				size += 10; // Fußzeile
			}
			while (size > 0) {
				int n = (int) Math.min(size, end - pos);
				pos += n;
				size -= n;
				if (size > 0) {
					if (eof) {
						return;
					}
					fill();
				}
			}
		}
	}

	private void resetState() {
		Arrays.fill(mdctOverlap, 0f);
		Arrays.fill(qmfState, 0f);
		reserv = 0;
		freeFormatBytes = 0;
		Arrays.fill(header, (byte) 0);
	}

	// ---- Frame-Kopf ----

	private static boolean hdrValid(byte[] h, int o) {
		int b1 = h[o + 1] & 0xff, b2 = h[o + 2] & 0xff;
		return h[o] == (byte) 0xff
				&& ((b1 & 0xF0) == 0xf0 || (b1 & 0xFE) == 0xe2)
				&& ((b1 >> 1) & 3) != 0
				&& (b2 >> 4) != 15
				&& ((b2 >> 2) & 3) != 3;
	}

	private static boolean hdrCompare(byte[] h1, int o1, byte[] h2, int o2) {
		return hdrValid(h2, o2)
				&& ((h1[o1 + 1] ^ h2[o2 + 1]) & 0xFE) == 0
				&& ((h1[o1 + 2] ^ h2[o2 + 2]) & 0x0C) == 0
				&& ((h1[o1 + 2] & 0xF0) == 0) == ((h2[o2 + 2] & 0xF0) == 0);
	}

	private static int hdrBitrateKbps(byte[] h, int o) {
		return 2 * HALFRATE[(h[o + 1] & 0x8) != 0 ? 1 : 0][((h[o + 1] >> 1) & 3) - 1][(h[o + 2] & 0xff) >> 4];
	}

	private static int hdrSampleRateHz(byte[] h, int o) {
		return G_HZ[(h[o + 2] >> 2) & 3] >> ((h[o + 1] & 0x8) != 0 ? 0 : 1) >> ((h[o + 1] & 0x10) != 0 ? 0 : 1);
	}

	/** Samples je Kanal: Layer I 384, sonst 1152 (MPEG-1) bzw. 576 (MPEG-2/2.5 Layer III). */
	private static int hdrFrameSamples(byte[] h, int o) {
		return (h[o + 1] & 6) == 6 ? 384 : (1152 >> ((h[o + 1] & 14) == 2 ? 1 : 0));
	}

	/** Frame-Länge in Bytes ohne Padding; bei Free-Format der übergebene Ersatzwert. */
	private static int hdrFrameBytes(byte[] h, int o, int freeFormatSize) {
		int frameBytes = hdrFrameSamples(h, o) * hdrBitrateKbps(h, o) * 125 / hdrSampleRateHz(h, o);
		if ((h[o + 1] & 6) == 6) {
			frameBytes &= ~3;
		}
		return frameBytes != 0 ? frameBytes : freeFormatSize;
	}

	private static int hdrPadding(byte[] h, int o) {
		return (h[o + 2] & 0x2) != 0 ? ((h[o + 1] & 6) == 6 ? 4 : 1) : 0;
	}

	private static boolean hdrIsNullOrTag(byte[] h, int o, int bytesLeft) {
		if (h[o] == 0 && h[o + 1] == 0 && h[o + 2] == 0 && h[o + 3] == 0) {
			return true;
		}
		return bytesLeft == 128 && h[o] == 'T' && h[o + 1] == 'A' && h[o + 2] == 'G';
	}

	/** Prüft, ob auf den Kopf bei o bis zu 10 passende Folgeköpfe kommen. */
	private static boolean matchFrame(byte[] b, int o, int bytes, int frameBytes) {
		int i = 0;
		for (int nmatch = 0; nmatch < MAX_FRAME_SYNC_MATCHES; nmatch++) {
			i += hdrFrameBytes(b, o + i, frameBytes) + hdrPadding(b, o + i);
			if (i + HDR_SIZE > bytes) {
				return nmatch > 0;
			}
			if (hdrIsNullOrTag(b, o + i, bytes - i)) {
				return nmatch > 0;
			}
			if (!hdrCompare(b, o, b, o + i)) {
				return false;
			}
		}
		return true;
	}

	/**
	 * Sucht den ersten gültigen Frame in b[o .. o+bytes), geprüft werden nur Startpositionen &lt; scanEnd.
	 * @return Versatz des Frames (Länge in foundFrameBytes) oder -1
	 */
	private int findFrame(byte[] b, int o, int bytes, int scanEnd) {
		for (int i = 0; i < scanEnd; i++) {
			int m = o + i;
			if (!hdrValid(b, m)) {
				continue;
			}
			int frameBytes = hdrFrameBytes(b, m, freeFormatBytes);
			int frameAndPadding = frameBytes + hdrPadding(b, m);
			// Free-Format: Länge aus dem Abstand zu zwei Folgeköpfen ableiten
			for (int k = HDR_SIZE; frameBytes == 0 && k < MAX_FREE_FORMAT_FRAME_SIZE && i + 2 * k < bytes - HDR_SIZE; k++) {
				if (hdrCompare(b, m, b, m + k)) {
					int fb = k - hdrPadding(b, m);
					int nextfb = fb + hdrPadding(b, m + k);
					if (i + k + nextfb + HDR_SIZE > bytes || !hdrCompare(b, m, b, m + k + nextfb)) {
						continue;
					}
					frameAndPadding = k;
					frameBytes = fb;
					freeFormatBytes = fb;
				}
			}
			if ((frameBytes != 0 && i + frameAndPadding <= bytes && matchFrame(b, m, bytes - i, frameBytes))
					|| (i == 0 && frameAndPadding == bytes)) {
				foundFrameBytes = frameAndPadding;
				return i;
			}
			freeFormatBytes = 0;
		}
		foundFrameBytes = 0;
		return -1;
	}

	// ---- Bitstrom ----

	private void bsInit(byte[] data, int off, int bytes) {
		bsBuf = data;
		bsOff = off;
		bsPos = 0;
		bsLimit = bytes * 8;
	}

	private int getBits(int n) {
		int s = bsPos & 7;
		int shl = n + s;
		int p = bsOff + (bsPos >> 3);
		if ((bsPos += n) > bsLimit) {
			return 0;
		}
		int cache = 0;
		int next = bsBuf[p++] & (255 >> s);
		while ((shl -= 8) > 0) {
			cache |= next << shl;
			next = bsBuf[p++] & 0xff;
		}
		return cache | (next >> -shl);
	}

	// ---- Layer III: Seiteninformation und Skalenfaktoren ----

	/** @return main_data_begin oder -1 bei ungültigen Daten */
	private int readSideInfo(boolean mono) {
		int tables, scfsi = 0;
		int mainDataBegin, part23Sum = 0;
		int grCount = mono ? 1 : 2;
		int srIdx = hMySampleRate;
		srIdx -= srIdx != 0 ? 1 : 0;

		if (hMpeg1) {
			grCount *= 2;
			mainDataBegin = getBits(9);
			scfsi = getBits(7 + grCount);
		} else {
			mainDataBegin = getBits(8 + grCount) >> grCount;
		}

		int g = 0;
		do {
			GrInfo gr = grInfo[g++];
			if (mono) {
				scfsi <<= 4;
			}
			gr.part23Length = getBits(12);
			part23Sum += gr.part23Length;
			gr.bigValues = getBits(9);
			if (gr.bigValues > 288) {
				return -1;
			}
			gr.globalGain = getBits(8);
			gr.scalefacCompress = getBits(hMpeg1 ? 4 : 9);
			gr.sfbtab = SCF_LONG[srIdx];
			gr.nLongSfb = 22;
			gr.nShortSfb = 0;
			if (getBits(1) != 0) {
				gr.blockType = getBits(2);
				if (gr.blockType == 0) {
					return -1;
				}
				gr.mixedBlockFlag = getBits(1);
				gr.regionCount[0] = 7;
				gr.regionCount[1] = 255;
				gr.regionCount[2] = 255;
				if (gr.blockType == SHORT_BLOCK_TYPE) {
					scfsi &= 0x0F0F;
					if (gr.mixedBlockFlag == 0) {
						gr.regionCount[0] = 8;
						gr.sfbtab = SCF_SHORT[srIdx];
						gr.nLongSfb = 0;
						gr.nShortSfb = 39;
					} else {
						gr.sfbtab = SCF_MIXED[srIdx];
						gr.nLongSfb = hMpeg1 ? 8 : 6;
						gr.nShortSfb = 30;
					}
				}
				tables = getBits(10);
				tables <<= 5;
				gr.subblockGain[0] = getBits(3);
				gr.subblockGain[1] = getBits(3);
				gr.subblockGain[2] = getBits(3);
			} else {
				gr.blockType = 0;
				gr.mixedBlockFlag = 0;
				tables = getBits(15);
				gr.regionCount[0] = getBits(4);
				gr.regionCount[1] = getBits(3);
				gr.regionCount[2] = 255;
			}
			gr.tableSelect[0] = tables >> 10;
			gr.tableSelect[1] = (tables >> 5) & 31;
			gr.tableSelect[2] = tables & 31;
			gr.preflag = hMpeg1 ? getBits(1) : (gr.scalefacCompress >= 500 ? 1 : 0);
			gr.scalefacScale = getBits(1);
			gr.count1Table = getBits(1);
			gr.scfsi = (scfsi >> 12) & 15;
			scfsi <<= 4;
		} while (--grCount != 0);

		if (part23Sum + bsPos > bsLimit + mainDataBegin * 8) {
			return -1;
		}
		return mainDataBegin;
	}

	private void readScalefactors(int[] scfOut, int[] ist, int[] sizes, int[] counts, int cntOff, int scfsi) {
		int p = 0;
		for (int i = 0; i < 4 && counts[cntOff + i] != 0; i++, scfsi *= 2) {
			int cnt = counts[cntOff + i];
			if ((scfsi & 8) != 0) {
				System.arraycopy(ist, p, scfOut, p, cnt);
			} else {
				int bits = sizes[i];
				if (bits == 0) {
					Arrays.fill(scfOut, p, p + cnt, 0);
					Arrays.fill(ist, p, p + cnt, 0);
				} else {
					int maxScf = scfsi < 0 ? (1 << bits) - 1 : -1;
					for (int k = 0; k < cnt; k++) {
						int s = getBits(bits);
						ist[p + k] = s == maxScf ? 255 : s;
						scfOut[p + k] = s;
					}
				}
			}
			p += cnt;
		}
		scfOut[p] = scfOut[p + 1] = scfOut[p + 2] = 0;
	}

	private static float ldexpQ2(float y, int expQ2) {
		int e;
		do {
			e = Math.min(30 * 4, expQ2);
			y *= EXPFRAC[e & 3] * (float) ((1 << 30) >> (e >> 2));
		} while ((expQ2 -= e) > 0);
		return y;
	}

	private void decodeScalefactors(int[] ist, GrInfo gr, int ch) {
		int[] part = SCF_PARTITIONS[(gr.nShortSfb != 0 ? 1 : 0) + (gr.nLongSfb == 0 ? 1 : 0)];
		int partOff = 0;
		int scfShift = gr.scalefacScale + 1, scfsi = gr.scfsi;

		if (hMpeg1) {
			int p = SCFC_DECODE[gr.scalefacCompress];
			scfSize[1] = scfSize[0] = p >> 2;
			scfSize[3] = scfSize[2] = p & 3;
		} else {
			int k, modprod;
			int istFlag = hIStereoBit && ch != 0 ? 1 : 0;
			int sfc = gr.scalefacCompress >> istFlag;
			for (k = istFlag * 3 * 4; sfc >= 0; sfc -= modprod, k += 4) {
				modprod = 1;
				for (int i = 3; i >= 0; i--) {
					scfSize[i] = sfc / modprod % MOD[k + i];
					modprod *= MOD[k + i];
				}
			}
			partOff = k;
			scfsi = -16;
		}
		readScalefactors(iscf, ist, scfSize, part, partOff, scfsi);

		if (gr.nShortSfb != 0) {
			int sh = 3 - scfShift;
			for (int i = 0; i < gr.nShortSfb; i += 3) {
				iscf[gr.nLongSfb + i] += gr.subblockGain[0] << sh;
				iscf[gr.nLongSfb + i + 1] += gr.subblockGain[1] << sh;
				iscf[gr.nLongSfb + i + 2] += gr.subblockGain[2] << sh;
			}
		} else if (gr.preflag != 0) {
			for (int i = 0; i < 10; i++) {
				iscf[11 + i] += PREAMP[i];
			}
		}

		// BITS_DEQUANTIZER_OUT = -1, MAX_SCFI = 44
		int gainExp = gr.globalGain - 4 - 210 - (hMsStereo ? 2 : 0);
		float gain = ldexpQ2(1 << (44 / 4), 44 - gainExp);
		for (int i = 0, n = gr.nLongSfb + gr.nShortSfb; i < n; i++) {
			scf[i] = ldexpQ2(gain, iscf[i] << scfShift);
		}
	}

	// ---- Layer III: Huffman und Requantisierung ----

	private static float pow43(int x) {
		int mult = 256;
		if (x < 129) {
			return POW43[16 + x];
		}
		if (x < 1024) {
			mult = 16;
			x <<= 3;
		}
		int sign = 2 * x & 64;
		float frac = (float) ((x & 63) - sign) / ((x & ~63) + sign);
		return POW43[16 + ((x + sign) >> 6)] * (1.f + frac * ((4.f / 3) + frac * (2.f / 9))) * mult;
	}

	private void huffman(int dst, GrInfo gr, int limit) {
		final float[] g = grbuf, sc = scf;
		final byte[] b = maindata;
		final int[] sfb = gr.sfbtab;
		float one = 0.0f;
		int ireg = 0, bigValCnt = gr.bigValues;
		int sfbI = 0, scfI = 0;
		int next = bsPos / 8;
		final int bsEnd = bsLimit / 8; // Bytes hinter dem Ende zählen als 0
		int cache = 0;
		int np, sh = (bsPos & 7) - 8;
		for (int k = 0; k < 4; k++) {
			cache = (cache << 8) | (next + k < bsEnd ? b[next + k] & 0xff : 0);
		}
		cache <<= bsPos & 7;
		next += 4;

		while (bigValCnt > 0 && next * 8 - 24 + sh <= limit) {
			int tabNum = gr.tableSelect[ireg];
			int sfbCnt = gr.regionCount[ireg++];
			int cb = TABINDEX[tabNum];
			int linbits = LINBITS[tabNum];
			do {
				np = sfb[sfbI++] / 2;
				int pairs = Math.min(bigValCnt, np);
				one = sc[scfI++];
				do {
					int w = 5;
					int leaf = TABS[cb + (cache >>> 27)];
					if (next * 8 - 24 + sh > limit) {
						break;
					}
					while (leaf < 0) {
						cache <<= w;
						sh += w;
						w = leaf & 7;
						leaf = TABS[cb + (cache >>> (32 - w)) - (leaf >> 3)];
					}
					cache <<= leaf >> 8;
					sh += leaf >> 8;

					for (int j = 0; j < 2; j++, dst++, leaf >>= 4) {
						int lsb = leaf & 0x0F;
						if (lsb == 15 && linbits != 0) {
							lsb += cache >>> (32 - linbits);
							cache <<= linbits;
							sh += linbits;
							while (sh >= 0 && next < bsEnd) {
								cache |= (b[next++] & 0xff) << sh;
								sh -= 8;
							}
							g[dst] = one * pow43(lsb) * (cache < 0 ? -1 : 1);
						} else {
							g[dst] = POW43[16 + lsb - 16 * (cache >>> 31)] * one;
						}
						if (lsb != 0) {
							cache <<= 1;
							sh++;
						}
					}
					while (sh >= 0 && next < bsEnd) {
						cache |= (b[next++] & 0xff) << sh;
						sh -= 8;
					}
				} while (--pairs != 0);
			} while ((bigValCnt -= np) > 0 && --sfbCnt >= 0);
		}

		final int[] cb1 = gr.count1Table != 0 ? TAB33 : TAB32;
		for (np = 1 - bigValCnt;; dst += 4) {
			int leaf = cb1[cache >>> 28];
			if ((leaf & 8) == 0) {
				leaf = cb1[(leaf >> 3) + (cache << 4 >>> (32 - (leaf & 3)))];
			}
			cache <<= leaf & 7;
			sh += leaf & 7;
			if (next * 8 - 24 + sh > limit) {
				break;
			}
			if (--np == 0) {
				np = sfb[sfbI++] / 2;
				if (np == 0) {
					break;
				}
				one = sc[scfI++];
			}
			if ((leaf & 128) != 0) {
				g[dst] = cache < 0 ? -one : one;
				cache <<= 1;
				sh++;
			}
			if ((leaf & 64) != 0) {
				g[dst + 1] = cache < 0 ? -one : one;
				cache <<= 1;
				sh++;
			}
			if (--np == 0) {
				np = sfb[sfbI++] / 2;
				if (np == 0) {
					break;
				}
				one = sc[scfI++];
			}
			if ((leaf & 32) != 0) {
				g[dst + 2] = cache < 0 ? -one : one;
				cache <<= 1;
				sh++;
			}
			if ((leaf & 16) != 0) {
				g[dst + 3] = cache < 0 ? -one : one;
				cache <<= 1;
				sh++;
			}
			while (sh >= 0 && next < bsEnd) {
				cache |= (b[next++] & 0xff) << sh;
				sh -= 8;
			}
		}

		bsPos = limit;
	}

	// ---- Layer III: Stereo ----

	private void midsideStereo(int left, int n) {
		final float[] g = grbuf;
		for (int i = left, e = left + n; i < e; i++) {
			float a = g[i];
			float b = g[i + 576];
			g[i] = a + b;
			g[i + 576] = a - b;
		}
	}

	private void intensityStereoBand(int left, int n, float kl, float kr) {
		final float[] g = grbuf;
		for (int i = left, e = left + n; i < e; i++) {
			g[i + 576] = g[i] * kr;
			g[i] = g[i] * kl;
		}
	}

	private void stereoTopBand(int right, int[] sfb, int nbands) {
		final float[] g = grbuf;
		maxBand[0] = maxBand[1] = maxBand[2] = -1;
		for (int i = 0; i < nbands; i++) {
			for (int k = 0; k < sfb[i]; k += 2) {
				if (g[right + k] != 0 || g[right + k + 1] != 0) {
					maxBand[i % 3] = i;
					break;
				}
			}
			right += sfb[i];
		}
	}

	private void stereoProcess(int left, int[] ist, int[] sfb, int mpeg2Sh) {
		int maxPos = hMpeg1 ? 7 : 64;
		for (int i = 0; sfb[i] != 0; i++) {
			int ipos = ist[i];
			if (i > maxBand[i % 3] && ipos < maxPos) {
				float kl, kr, s = hMsBit ? 1.41421356f : 1;
				if (hMpeg1) {
					kl = PAN[2 * ipos];
					kr = PAN[2 * ipos + 1];
				} else {
					kl = 1;
					kr = ldexpQ2(1, (ipos + 1) >> 1 << mpeg2Sh);
					if ((ipos & 1) != 0) {
						kl = kr;
						kr = 1;
					}
				}
				intensityStereoBand(left, sfb[i], kl * s, kr * s);
			} else if (hMsBit) {
				midsideStereo(left, sfb[i]);
			}
			left += sfb[i];
		}
	}

	private void intensityStereo(int[] ist, GrInfo gr, GrInfo grRight) {
		int nSfb = gr.nLongSfb + gr.nShortSfb;
		int maxBlocks = gr.nShortSfb != 0 ? 3 : 1;

		stereoTopBand(576, gr.sfbtab, nSfb);
		if (gr.nLongSfb != 0) {
			maxBand[0] = maxBand[1] = maxBand[2] = Math.max(Math.max(maxBand[0], maxBand[1]), maxBand[2]);
		}
		for (int i = 0; i < maxBlocks; i++) {
			int defaultPos = hMpeg1 ? 3 : 0;
			int itop = nSfb - maxBlocks + i;
			int prev = itop - maxBlocks;
			ist[itop] = maxBand[i] >= prev ? defaultPos : ist[prev];
		}
		stereoProcess(0, ist, gr.sfbtab, grRight.scalefacCompress & 1);
	}

	// ---- Layer III: Umsortieren, Antialias, IMDCT ----

	private void reorder(int off, int[] sfb, int sfbI) {
		final float[] g = grbuf, scratch = syn;
		int src = off, dst = 0, len;
		for (; (len = sfb[sfbI]) != 0; sfbI += 3, src += 2 * len) {
			for (int i = 0; i < len; i++, src++) {
				scratch[dst++] = g[src];
				scratch[dst++] = g[src + len];
				scratch[dst++] = g[src + 2 * len];
			}
		}
		System.arraycopy(scratch, 0, g, off, dst);
	}

	private void antialias(int off, int nbands) {
		final float[] g = grbuf, aa0 = AA[0], aa1 = AA[1];
		for (; nbands > 0; nbands--, off += 18) {
			for (int i = 0; i < 8; i++) {
				float u = g[off + 18 + i];
				float d = g[off + 17 - i];
				g[off + 18 + i] = u * aa0[i] - d * aa1[i];
				g[off + 17 - i] = u * aa1[i] + d * aa0[i];
			}
		}
	}

	private static void dct39(float[] y) {
		float s0, s1, s2, s3, s4, s5, s6, s7, s8, t0, t2, t4;

		s0 = y[0]; s2 = y[2]; s4 = y[4]; s6 = y[6]; s8 = y[8];
		t0 = s0 + s6 * 0.5f;
		s0 -= s6;
		t4 = (s4 + s2) * 0.93969262f;
		t2 = (s8 + s2) * 0.76604444f;
		s6 = (s4 - s8) * 0.17364818f;
		s4 += s8 - s2;

		s2 = s0 - s4 * 0.5f;
		y[4] = s4 + s0;
		s8 = t0 - t2 + s6;
		s0 = t0 - t4 + t2;
		s4 = t0 + t4 - s6;

		s1 = y[1]; s3 = y[3]; s5 = y[5]; s7 = y[7];

		s3 *= 0.86602540f;
		t0 = (s5 + s1) * 0.98480775f;
		t4 = (s5 - s7) * 0.34202014f;
		t2 = (s1 + s7) * 0.64278761f;
		s1 = (s1 - s5 - s7) * 0.86602540f;

		s5 = t0 - s3 - t2;
		s7 = t4 - s3 - t0;
		s3 = t4 + s3 - t2;

		y[0] = s4 - s7;
		y[1] = s2 + s1;
		y[2] = s0 - s3;
		y[3] = s8 + s5;
		y[5] = s8 - s5;
		y[6] = s0 + s3;
		y[7] = s2 - s1;
		y[8] = s4 + s7;
	}

	private void imdct36(int g, int ov, float[] window, int nbands) {
		final float[] gb = grbuf, overlap = mdctOverlap, co = this.co, si = this.si;
		for (int j = 0; j < nbands; j++, g += 18, ov += 9) {
			co[0] = -gb[g];
			si[0] = gb[g + 17];
			for (int i = 0; i < 4; i++) {
				si[8 - 2 * i] = gb[g + 4 * i + 1] - gb[g + 4 * i + 2];
				co[1 + 2 * i] = gb[g + 4 * i + 1] + gb[g + 4 * i + 2];
				si[7 - 2 * i] = gb[g + 4 * i + 4] - gb[g + 4 * i + 3];
				co[2 + 2 * i] = -(gb[g + 4 * i + 3] + gb[g + 4 * i + 4]);
			}
			dct39(co);
			dct39(si);

			si[1] = -si[1];
			si[3] = -si[3];
			si[5] = -si[5];
			si[7] = -si[7];

			for (int i = 0; i < 9; i++) {
				float ovl = overlap[ov + i];
				float sum = co[i] * TWID9[9 + i] + si[i] * TWID9[i];
				overlap[ov + i] = co[i] * TWID9[i] - si[i] * TWID9[9 + i];
				gb[g + i] = ovl * window[i] - sum * window[9 + i];
				gb[g + 17 - i] = ovl * window[9 + i] + sum * window[i];
			}
		}
	}

	private static void idct3(float x0, float x1, float x2, float[] dst) {
		float m1 = x1 * 0.86602540f;
		float a1 = x0 - x2 * 0.5f;
		dst[1] = x0 + x2;
		dst[0] = a1 + m1;
		dst[2] = a1 - m1;
	}

	private void imdct12(float[] x, int xo, float[] dst, int d, int ov) {
		final float[] overlap = mdctOverlap, co = this.co, si = this.si;
		idct3(-x[xo], x[xo + 6] + x[xo + 3], x[xo + 12] + x[xo + 9], co);
		idct3(x[xo + 15], x[xo + 12] - x[xo + 9], x[xo + 6] - x[xo + 3], si);
		si[1] = -si[1];

		for (int i = 0; i < 3; i++) {
			float ovl = overlap[ov + i];
			float sum = co[i] * TWID3[3 + i] + si[i] * TWID3[i];
			overlap[ov + i] = co[i] * TWID3[i] - si[i] * TWID3[3 + i];
			dst[d + i] = ovl * TWID3[2 - i] - sum * TWID3[5 - i];
			dst[d + 5 - i] = ovl * TWID3[5 - i] + sum * TWID3[2 - i];
		}
	}

	private void imdctShort(int g, int ov, int nbands) {
		final float[] gb = grbuf, overlap = mdctOverlap, tmp = tmp18;
		for (; nbands > 0; nbands--, ov += 9, g += 18) {
			System.arraycopy(gb, g, tmp, 0, 18);
			System.arraycopy(overlap, ov, gb, g, 6);
			imdct12(tmp, 0, gb, g + 6, ov + 6);
			imdct12(tmp, 1, gb, g + 12, ov + 6);
			imdct12(tmp, 2, overlap, ov, ov + 6);
		}
	}

	private void changeSign(int g) {
		final float[] gb = grbuf;
		g += 18;
		for (int b = 0; b < 32; b += 2, g += 36) {
			for (int i = 1; i < 18; i += 2) {
				gb[g + i] = -gb[g + i];
			}
		}
	}

	private void imdctGr(int g, int ov, int blockType, int nLongBands) {
		if (nLongBands != 0) {
			imdct36(g, ov, MDCT_WINDOW[0], nLongBands);
			g += 18 * nLongBands;
			ov += 9 * nLongBands;
		}
		if (blockType == SHORT_BLOCK_TYPE) {
			imdctShort(g, ov, 32 - nLongBands);
		} else {
			imdct36(g, ov, MDCT_WINDOW[blockType == STOP_BLOCK_TYPE ? 1 : 0], 32 - nLongBands);
		}
	}

	// ---- Layer III: Bit-Reservoir ----

	private void saveReservoir() {
		int p = (bsPos + 7) / 8;
		int remains = bsLimit / 8 - p;
		if (remains > MAX_BITRESERVOIR_BYTES) {
			p += remains - MAX_BITRESERVOIR_BYTES;
			remains = MAX_BITRESERVOIR_BYTES;
		}
		if (remains > 0) {
			System.arraycopy(maindata, p, reservBuf, 0, remains);
		}
		reserv = Math.max(0, remains);
	}

	/** Setzt Reservoir + Frame-Nutzdaten zu maindata zusammen; false, wenn das Reservoir nicht reicht. */
	private boolean restoreReservoir(int mainDataBegin) {
		int frameBytes = (bsLimit - bsPos) / 8;
		int bytesHave = Math.min(reserv, mainDataBegin);
		System.arraycopy(reservBuf, Math.max(0, reserv - mainDataBegin), maindata, 0, bytesHave);
		System.arraycopy(bsBuf, bsOff + bsPos / 8, maindata, bytesHave, frameBytes);
		bsInit(maindata, 0, bytesHave + frameBytes);
		return reserv >= mainDataBegin;
	}

	private void l3Decode(int grBase, int nch) {
		for (int ch = 0; ch < nch; ch++) {
			GrInfo gr = grInfo[grBase + ch];
			int limit = bsPos + gr.part23Length;
			decodeScalefactors(istPos[ch], gr, ch);
			huffman(576 * ch, gr, limit);
		}

		if (hIStereoBit) {
			intensityStereo(istPos[1], grInfo[grBase], grInfo[grBase + 1]);
		} else if (hMsStereo) {
			midsideStereo(0, 576);
		}

		for (int ch = 0; ch < nch; ch++) {
			GrInfo gr = grInfo[grBase + ch];
			int aaBands = 31;
			int nLongBands = (gr.mixedBlockFlag != 0 ? 2 : 0) << (hMySampleRate == 2 ? 1 : 0);

			if (gr.nShortSfb != 0) {
				aaBands = nLongBands - 1;
				reorder(576 * ch + nLongBands * 18, gr.sfbtab, gr.nLongSfb);
			}

			antialias(576 * ch, aaBands);
			imdctGr(576 * ch, 288 * ch, gr.blockType, nLongBands);
			changeSign(576 * ch);
		}
	}

	// ---- Polyphasen-Synthese ----

	private void dctII(int off, int n) {
		final float[] g = grbuf, t = dctT;
		for (int k = 0; k < n; k++) {
			int y = off + k;

			for (int i = 0; i < 8; i++) {
				float x0 = g[y + i * 18];
				float x1 = g[y + (15 - i) * 18];
				float x2 = g[y + (16 + i) * 18];
				float x3 = g[y + (31 - i) * 18];
				float t0 = x0 + x3;
				float t1 = x1 + x2;
				float t2 = (x1 - x2) * SEC[3 * i];
				float t3 = (x0 - x3) * SEC[3 * i + 1];
				t[i] = t0 + t1;
				t[8 + i] = (t0 - t1) * SEC[3 * i + 2];
				t[16 + i] = t3 + t2;
				t[24 + i] = (t3 - t2) * SEC[3 * i + 2];
			}
			for (int x = 0; x < 32; x += 8) {
				float x0 = t[x], x1 = t[x + 1], x2 = t[x + 2], x3 = t[x + 3], x4 = t[x + 4], x5 = t[x + 5], x6 = t[x + 6], x7 = t[x + 7], xt;
				xt = x0 - x7; x0 += x7;
				x7 = x1 - x6; x1 += x6;
				x6 = x2 - x5; x2 += x5;
				x5 = x3 - x4; x3 += x4;
				x4 = x0 - x3; x0 += x3;
				x3 = x1 - x2; x1 += x2;
				t[x] = x0 + x1;
				t[x + 4] = (x0 - x1) * 0.70710677f;
				x5 = x5 + x6;
				x6 = (x6 + x7) * 0.70710677f;
				x7 = x7 + xt;
				x3 = (x3 + x4) * 0.70710677f;
				x5 -= x7 * 0.198912367f; // Drehung um PI/8
				x7 += x5 * 0.382683432f;
				x5 -= x7 * 0.198912367f;
				x0 = xt - x6; xt += x6;
				t[x + 1] = (xt + x7) * 0.50979561f;
				t[x + 2] = (x4 + x3) * 0.54119611f;
				t[x + 3] = (x0 - x5) * 0.60134488f;
				t[x + 5] = (x0 + x5) * 0.89997619f;
				t[x + 6] = (x4 - x3) * 1.30656302f;
				t[x + 7] = (xt - x7) * 2.56291556f;
			}
			for (int i = 0; i < 7; i++, y += 4 * 18) {
				g[y] = t[i];
				g[y + 18] = t[16 + i] + t[24 + i] + t[24 + i + 1];
				g[y + 36] = t[8 + i] + t[8 + i + 1];
				g[y + 54] = t[16 + i + 1] + t[24 + i] + t[24 + i + 1];
			}
			g[y] = t[7];
			g[y + 18] = t[16 + 7] + t[24 + 7];
			g[y + 36] = t[8 + 7];
			g[y + 54] = t[24 + 7];
		}
	}

	/** Rundet auf 16 Bit (von null weg) und begrenzt, wie mp3d_scale_pcm. */
	private static short scalePcm(float sample) {
		if (sample >= 32766.5) {
			return (short) 32767;
		}
		if (sample <= -32767.5) {
			return (short) -32768;
		}
		int s = (int) (sample + .5f);
		if (s < 0) {
			s--;
		}
		return (short) s;
	}

	private void synthPair(short[] pcm, int p, int nch, int z) {
		final float[] l = syn;
		float a;
		a = (l[z + 14 * 64] - l[z]) * 29;
		a += (l[z + 1 * 64] + l[z + 13 * 64]) * 213;
		a += (l[z + 12 * 64] - l[z + 2 * 64]) * 459;
		a += (l[z + 3 * 64] + l[z + 11 * 64]) * 2037;
		a += (l[z + 10 * 64] - l[z + 4 * 64]) * 5153;
		a += (l[z + 5 * 64] + l[z + 9 * 64]) * 6574;
		a += (l[z + 8 * 64] - l[z + 6 * 64]) * 37489;
		a += l[z + 7 * 64] * 75038;
		pcm[p] = scalePcm(a);

		z += 2;
		a = l[z + 14 * 64] * 104;
		a += l[z + 12 * 64] * 1567;
		a += l[z + 10 * 64] * 9727;
		a += l[z + 8 * 64] * 64019;
		a += l[z + 6 * 64] * -9975;
		a += l[z + 4 * 64] * -45;
		a += l[z + 2 * 64] * 146;
		a += l[z] * -5;
		pcm[p + 16 * nch] = scalePcm(a);
	}

	private void synth(int xl, short[] pcm, int dstl, int nch, int lins) {
		final float[] g = grbuf, l = syn, a = synA, b = synB;
		int xr = xl + 576 * (nch - 1);
		int dstr = dstl + (nch - 1);
		int zlin = lins + 15 * 64;
		int w = 0;

		l[zlin + 4 * 15] = g[xl + 18 * 16];
		l[zlin + 4 * 15 + 1] = g[xr + 18 * 16];
		l[zlin + 4 * 15 + 2] = g[xl];
		l[zlin + 4 * 15 + 3] = g[xr];

		l[zlin + 4 * 31] = g[xl + 1 + 18 * 16];
		l[zlin + 4 * 31 + 1] = g[xr + 1 + 18 * 16];
		l[zlin + 4 * 31 + 2] = g[xl + 1];
		l[zlin + 4 * 31 + 3] = g[xr + 1];

		synthPair(pcm, dstr, nch, lins + 4 * 15 + 1);
		synthPair(pcm, dstr + 32 * nch, nch, lins + 4 * 15 + 64 + 1);
		synthPair(pcm, dstl, nch, lins + 4 * 15);
		synthPair(pcm, dstl + 32 * nch, nch, lins + 4 * 15 + 64);

		for (int i = 14; i >= 0; i--) {
			l[zlin + 4 * i] = g[xl + 18 * (31 - i)];
			l[zlin + 4 * i + 1] = g[xr + 18 * (31 - i)];
			l[zlin + 4 * i + 2] = g[xl + 1 + 18 * (31 - i)];
			l[zlin + 4 * i + 3] = g[xr + 1 + 18 * (31 - i)];
			l[zlin + 4 * (i + 16)] = g[xl + 1 + 18 * (1 + i)];
			l[zlin + 4 * (i + 16) + 1] = g[xr + 1 + 18 * (1 + i)];
			l[zlin + 4 * (i - 16) + 2] = g[xl + 18 * (1 + i)];
			l[zlin + 4 * (i - 16) + 3] = g[xr + 18 * (1 + i)];

			// S0(0) S2(1) S1(2) S2(3) S1(4) S2(5) S1(6) S2(7)
			for (int k = 0; k < 8; k++) {
				float w0 = WIN[w++];
				float w1 = WIN[w++];
				int vz = zlin + 4 * i - k * 64;
				int vy = zlin + 4 * i - (15 - k) * 64;
				if (k == 0) {
					for (int j = 0; j < 4; j++) {
						b[j] = l[vz + j] * w1 + l[vy + j] * w0;
						a[j] = l[vz + j] * w0 - l[vy + j] * w1;
					}
				} else if ((k & 1) != 0) {
					for (int j = 0; j < 4; j++) {
						b[j] += l[vz + j] * w1 + l[vy + j] * w0;
						a[j] += l[vy + j] * w1 - l[vz + j] * w0;
					}
				} else {
					for (int j = 0; j < 4; j++) {
						b[j] += l[vz + j] * w1 + l[vy + j] * w0;
						a[j] += l[vz + j] * w0 - l[vy + j] * w1;
					}
				}
			}

			pcm[dstr + (15 - i) * nch] = scalePcm(a[1]);
			pcm[dstr + (17 + i) * nch] = scalePcm(b[1]);
			pcm[dstl + (15 - i) * nch] = scalePcm(a[0]);
			pcm[dstl + (17 + i) * nch] = scalePcm(b[0]);
			pcm[dstr + (47 - i) * nch] = scalePcm(a[3]);
			pcm[dstr + (49 + i) * nch] = scalePcm(b[3]);
			pcm[dstl + (47 - i) * nch] = scalePcm(a[2]);
			pcm[dstl + (49 + i) * nch] = scalePcm(b[2]);
		}
	}

	private void synthGranule(int nbands, int nch, short[] pcm, int pcmOff) {
		for (int i = 0; i < nch; i++) {
			dctII(576 * i, nbands);
		}

		System.arraycopy(qmfState, 0, syn, 0, 15 * 64);
		Arrays.fill(syn, 15 * 64, 15 * 64 + 64 * nbands, 0f);

		for (int i = 0; i < nbands; i += 2) {
			synth(i, pcm, pcmOff + 32 * nch * i, nch, i * 64);
		}
		if (nch == 1) {
			for (int i = 0; i < 15 * 64; i += 2) {
				qmfState[i] = syn[nbands * 64 + i];
			}
		} else {
			System.arraycopy(syn, nbands * 64, qmfState, 0, 15 * 64);
		}
	}

	// ---- Frame ----

	/** Erkennt den Xing/Info- bzw. VBRI-Kopf-Frame (enthält keine Audiodaten). */
	private boolean isInfoFrame(byte[] b, int hdr, int frameSize, boolean mono) {
		int crc = (b[hdr + 1] & 1) == 0 ? 2 : 0;
		int o = hdr + HDR_SIZE + crc + (hMpeg1 ? (mono ? 17 : 32) : (mono ? 9 : 17));
		if (o + 4 <= hdr + frameSize) {
			if ((b[o] == 'X' && b[o + 1] == 'i' && b[o + 2] == 'n' && b[o + 3] == 'g')
					|| (b[o] == 'I' && b[o + 1] == 'n' && b[o + 2] == 'f' && b[o + 3] == 'o')) {
				return true;
			}
		}
		o = hdr + HDR_SIZE + 32;
		return o + 4 <= hdr + frameSize && b[o] == 'V' && b[o + 1] == 'B' && b[o + 2] == 'R' && b[o + 3] == 'I';
	}

	/** @return Samples je Kanal oder 0, wenn der Frame nichts liefert (übersprungen/kaputt) */
	private int decodeFrame(byte[] b, int hdr, int frameSize) {
		for (int[] ip : istPos) {
			Arrays.fill(ip, 0);
		}
		System.arraycopy(b, hdr, header, 0, HDR_SIZE);
		int b1 = b[hdr + 1] & 0xff, b3 = b[hdr + 3] & 0xff;
		boolean mono = (b3 & 0xC0) == 0xC0;
		int nch = mono ? 1 : 2;
		hMpeg1 = (b1 & 0x8) != 0;
		hMsStereo = (b3 & 0xE0) == 0x60;
		hIStereoBit = (b3 & 0x10) != 0;
		hMsBit = (b3 & 0x20) != 0;
		hMySampleRate = ((b[hdr + 2] >> 2) & 3) + (((b1 >> 3) & 1) + ((b1 >> 4) & 1)) * 3;
		int layer = 4 - ((b1 >> 1) & 3);
		boolean first = firstFrame;
		firstFrame = false;

		if (layer != 3) {
			return 0; // Layer I/II: nicht unterstützt, Frame überspringen
		}
		if (first && isInfoFrame(b, hdr, frameSize, mono)) {
			return 0;
		}

		bsInit(b, hdr + HDR_SIZE, frameSize - HDR_SIZE);
		if ((b1 & 1) == 0) {
			getBits(16); // CRC
		}

		int mainDataBegin = readSideInfo(mono);
		if (mainDataBegin < 0 || bsPos > bsLimit) {
			header[0] = 0;
			return 0;
		}
		boolean success = restoreReservoir(mainDataBegin);
		if (success) {
			int pcmOff = 0;
			for (int igr = 0; igr < (hMpeg1 ? 2 : 1); igr++, pcmOff += 576 * nch) {
				Arrays.fill(grbuf, 0f);
				l3Decode(igr * nch, nch);
				synthGranule(18, nch, out, pcmOff);
			}
		}
		saveReservoir();
		if (!success) {
			return 0;
		}
		channels = nch;
		sampleRate = hdrSampleRateHz(header, 0);
		return hdrFrameSamples(header, 0);
	}
}
